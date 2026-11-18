import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import { parseReview } from '../lib/reviews.js';
import reviewApi from '../netlify/server/index.mjs';

const submission = {
  'review-form': 'reviews',
  'review-id': randomUUID(),
  'bot-field': '',
  name: ' Jordan K. ',
  flavor: 'Cookies & Cream',
  rating: '4',
  review: ' The cookies were delicious! ',
};

test('verified review data is trimmed, validated, and has a stable ID for retries', () => {
  const parsed = parseReview(submission)!;
  assert.equal(parsed.name, 'Jordan K.');
  assert.equal(parsed.text, 'The cookies were delicious!');
  assert.equal(parsed.rating, 4);
  assert.equal(parsed.id, submission['review-id']);
  assert.deepEqual(parseReview(submission), parsed);
  const native = { ...submission, 'review-id': '' };
  assert.equal(parseReview(native)!.id, parseReview(native)!.id);
});

test('unrelated forms, honeypots, missing content, invalid ratings and oversized reviews are ignored', () => {
  const invalid = [
    { 'review-form': 'contact' }, { 'bot-field': 'spam' },
    { name: '' }, { name: '   ' }, { name: 'a'.repeat(81) },
    { review: '' }, { review: '   ' }, { review: 'a'.repeat(2001) },
    { flavor: '<img src=x onerror=alert(1)>' },
    ...['0', '6', '3.5', 'bad', ''].map((rating) => ({ rating })),
  ];
  for (const fields of invalid) assert.equal(parseReview({ ...submission, ...fields }), null);
});

test('review API is read-only and does not handle unrelated paths', async () => {
  const response = await reviewApi(new Request('https://example.com/api/reviews', { method: 'POST' }));
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('Allow'), 'GET');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal((await reviewApi(new Request('https://example.com/other'))).status, 404);
});

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const script = await readFile(new URL('../assets/js/app.js', import.meta.url), 'utf8');

async function browser(fetchHandler: (url: string, options?: RequestInit) => Promise<Response>) {
  const { document, window } = parseHTML(html);
  // Browsers select the first option by default; this DOM fixture needs it explicit.
  document.querySelector('#rev-flavor option')!.setAttribute('selected', '');
  const form = document.getElementById('review-form') as HTMLFormElement;
  form.reportValidity = () => true;
  let resets = 0;
  form.reset = () => {
    resets++;
    for (const id of ['rev-name', 'rev-text', 'rev-id-input']) {
      (document.getElementById(id) as HTMLInputElement).value = '';
    }
  };
  const timers: Array<() => Promise<void>> = [];
  class FormFields extends URLSearchParams {
    constructor(element: HTMLFormElement) {
      super();
      for (const field of element.querySelectorAll<HTMLInputElement>('input[name], select[name], textarea[name]')) {
        this.append(field.name || field.getAttribute('name')!, field.value);
      }
    }
  }
  const context = vm.createContext({
    document, window: { scrollTo() {} }, navigator: {},
    localStorage: {
      getItem: (key: string) => key === 'elsweets_reviews_v1'
        ? JSON.stringify([{ name: 'Old private browser review' }]) : null,
      setItem() { throw new Error('Reviews must not use localStorage'); },
    },
    crypto: { randomUUID }, fetch: fetchHandler, URLSearchParams, FormData: FormFields,
    setTimeout: (callback: () => Promise<void>) => { timers.push(callback); return timers.length; },
    clearTimeout() {},
  });
  vm.runInContext(script, context);
  await new Promise(setImmediate);
  return {
    document, form, timers, resets: () => resets,
    submit: async () => {
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await new Promise(setImmediate);
    },
    fill: () => {
      (document.getElementById('rev-name') as HTMLInputElement).value = 'Jordan K.';
      (document.getElementById('rev-text') as HTMLTextAreaElement).value = 'These cookies are delicious!';
    },
  };
}

test('fresh browsers load shared reviews and render customer content as text', async () => {
  const reviews = [{
    id: randomUUID(), name: '<img src=x onerror=alert(1)>',
    flavor: 'Cookies & Cream', text: '<script>alert(1)</script> & delicious!',
    rating: 4, createdAt: '2026-11-18T12:00:00.000Z',
  }];
  const fetchReviews = async () => Response.json({ reviews });
  for (let i = 0; i < 2; i++) {
    const page = await browser(fetchReviews);
    const list = page.document.getElementById('customer-reviews-list')!;
    assert.match(list.textContent!, /Cookies & Cream/);
    assert.match(list.textContent!, /<script>alert\(1\)<\/script>/);
    assert.equal(list.querySelector('img, script'), null);
    assert.doesNotMatch(list.textContent!, /Old private browser review/);
  }
});

for (const failure of ['http', 'network']) {
  test(`failed ${failure} submission keeps entries, prevents duplicate clicks, and allows retry`, async () => {
    let requests = 0;
    let resolvePost: (response: Response) => void = () => {};
    let rejectPost: (error: Error) => void = () => {};
    const page = await browser(async (url) => {
      if (url === '/api/reviews') return Response.json({ reviews: [] });
      requests++;
      return new Promise<Response>((resolve, reject) => { resolvePost = resolve; rejectPost = reject; });
    });
    page.fill();
    await page.submit();
    await page.submit();
    assert.equal(requests, 1);
    if (failure === 'http') resolvePost(new Response('Unavailable', { status: 503 }));
    else rejectPost(new Error('Offline'));
    await new Promise(setImmediate);
    assert.equal(page.resets(), 0);
    assert.equal((page.document.getElementById('rev-name') as HTMLInputElement).value, 'Jordan K.');
    assert.match(page.document.getElementById('review-form-status')!.textContent!, /could not be submitted/);
    assert.equal(page.form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled, false);
    assert.match(page.document.getElementById('customer-reviews-list')!.textContent!, /No customer-submitted/);
  });
}

test('successful submissions include all registered fields and refresh the shared list after processing', async () => {
  let saved: Record<string, string> | undefined;
  const page = await browser(async (url, options) => {
    if (url === '/') {
      assert.equal(options?.headers && (options.headers as Record<string, string>)['Content-Type'], 'application/x-www-form-urlencoded');
      saved = Object.fromEntries(new URLSearchParams(String(options?.body)));
      return new Response('OK');
    }
    const review = saved && parseReview(saved);
    return Response.json({ reviews: review ? [{ ...review, createdAt: '2026-11-18T12:00:00Z' }] : [] });
  });
  page.fill();
  page.document.querySelector<HTMLButtonElement>('[data-star="3"]')!.click();
  await page.submit();
  assert.equal(saved?.['form-name'], 'reviews');
  assert.equal(saved?.rating, '3');
  assert.ok(saved?.['review-id']);
  assert.ok(Object.hasOwn(saved!, 'bot-field'));
  assert.equal(page.resets(), 1);
  assert.match(page.document.getElementById('review-form-status')!.textContent!, /has been submitted/);
  await page.timers[0]();
  assert.match(page.document.getElementById('review-form-status')!.textContent!, /now published/);
  assert.match(page.document.getElementById('customer-reviews-list')!.textContent!, /These cookies are delicious!/);
});

test('review loading failures show a working retry instead of an empty list', async () => {
  let attempts = 0;
  const page = await browser(async () => ++attempts === 1
    ? new Response('Unavailable', { status: 503 })
    : Response.json({ reviews: [] }));
  assert.match(page.document.getElementById('customer-reviews-list')!.textContent!, /could not be loaded/);
  page.document.querySelector<HTMLButtonElement>('[data-retry-reviews]')!.click();
  await new Promise(setImmediate);
  assert.match(page.document.getElementById('customer-reviews-list')!.textContent!, /No customer-submitted/);
});
