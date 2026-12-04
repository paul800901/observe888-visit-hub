const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const appendedScripts = [];
const storage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key)
  };
};

const document = {
  body: { dataset: {} },
  head: { appendChild: (element) => appendedScripts.push(element) },
  title: 'Tracking test',
  readyState: 'complete',
  addEventListener() {},
  createElement: () => ({
    setAttribute(name, value) {
      this[name] = value;
    }
  }),
  querySelector: () => null,
  querySelectorAll: () => []
};

const window = {
  document,
  location: {
    href: 'https://www.observe888.com/south/?utm_source=meta&utm_medium=paid_social&utm_campaign=test',
    pathname: '/south/',
    search: '?utm_source=meta&utm_medium=paid_social&utm_campaign=test'
  },
  innerWidth: 390,
  innerHeight: 844,
  localStorage: storage(),
  sessionStorage: storage(),
  crypto: globalThis.crypto,
  setTimeout,
  URL,
  URLSearchParams
};

const context = vm.createContext({
  Blob,
  console,
  document,
  fetch: async () => true,
  navigator: { sendBeacon: () => true },
  setTimeout,
  URL,
  URLSearchParams,
  window
});

vm.runInContext(fs.readFileSync(path.join(root, 'observe888-tracking-config.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'observe888-tracking.js'), 'utf8'), context);

assert.equal(window.OBSERVE888_TRACKING_CONFIG.metaPixel.pixelId, '1757114428809371');
assert.equal(typeof window.fbq, 'function');
assert.equal(appendedScripts.some((script) => script.src === 'https://connect.facebook.net/en_US/fbevents.js'), true);

window.Observe888Tracker.track('click_line_south', { cta_type: 'line', store: 'south' });
window.Observe888Tracker.track('click_call_south', { cta_type: 'call', store: 'south' });
window.Observe888Tracker.track('click_booking_south', { cta_type: 'booking', store: 'south' });
window.Observe888Tracker.track('click_map_south', { cta_type: 'map', store: 'south' });

const queuedEvents = window.fbq.queue.map((args) => Array.from(args));
assert.deepEqual(queuedEvents[0], ['init', '1757114428809371']);
assert.deepEqual(queuedEvents[1], ['track', 'PageView']);
assert.equal(queuedEvents.some((args) => args[0] === 'track' && args[1] === 'Lead' && args[2].content_category === 'line'), true);
assert.equal(queuedEvents.some((args) => args[0] === 'trackCustom' && args[1] === 'LineClick'), false);
assert.equal(queuedEvents.some((args) => args[0] === 'track' && args[1] === 'Contact' && args[2].content_category === 'call'), true);
assert.equal(queuedEvents.some((args) => args[0] === 'track' && args[1] === 'Contact' && args[2].content_category === 'line'), false);
assert.equal(queuedEvents.some((args) => args[1] === 'Schedule'), true);
assert.equal(queuedEvents.some((args) => args[1] === 'FindLocation'), true);

const lineConversion = 'AW-17875250530/QwVXCKOYxIccEOLaystC';
const phoneConversion = 'AW-17875250530/G5IPCJXLu4ccEOLaystC';

function makeAnchor(href, target = '') {
  return Object.assign(new EventTarget(), {
    dataset: {},
    href,
    target,
    getAttribute(name) { return this[name]; }
  });
}

function loadPageBindings(page) {
  const html = fs.readFileSync(path.join(root, page, 'index.html'), 'utf8');
  window.location = new URL('https://www.observe888.com/' + page + '/');
  const anchors = new Map();
  for (const [tag, id] of html.matchAll(/<a\b[^>]*\bid="([^"]+)"[^>]*>/g)) {
    const href = tag.match(/\bhref="([^"]+)"/)[1];
    const target = tag.match(/\btarget="([^"]+)"/)?.[1];
    anchors.set('#' + id, makeAnchor(new URL(href, window.location).href, target));
  }
  document.querySelector = (selector) => anchors.get(selector) || null;
  for (const [, script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    vm.runInContext(script, context);
  }
  return anchors;
}

async function checkClick(anchor, name, type, eventType, channel, metaEvent, conversion) {
  const gtagCalls = [];
  const pixelCalls = [];
  const bodies = [];
  window.gtag = (...args) => gtagCalls.push(args);
  window.fbq = (...args) => pixelCalls.push(args);
  window.setTimeout = () => {};
  // Exercise the fetch fallback for Calendar and the beacon transport for the other clicks.
  context.navigator.sendBeacon = (url, blob) => {
    if (name === 'click_booking_calendar') return false;
    bodies.push(blob.text());
    return true;
  };
  context.fetch = async (url, options) => { bodies.push(options.body); };

  const pageHref = window.location.href;
  const event = new Event('click', { cancelable: true });
  anchor.dispatchEvent(event);
  assert.equal(bodies.length, 1, name);
  const payload = JSON.parse(await bodies[0]);
  assert.deepEqual(
    [payload.event_name, payload.cta_type, payload.event_type, payload.contact_channel, payload.href],
    [name, type, eventType, channel, anchor.href]
  );
  const gaEvents = gtagCalls.filter(([method, event]) => method === 'event' && event === name);
  assert.equal(gaEvents.length, 1, name);
  assert.equal(gaEvents[0][2].cta_type, type);
  assert.deepEqual(pixelCalls.map(([method, event]) => [method, event]), [['track', metaEvent]]);
  const conversions = gtagCalls.filter(([method, event]) => method === 'event' && event === 'conversion');
  assert.deepEqual(conversions.map(([, , params]) => params.send_to), conversion ? [conversion] : []);
  assert.equal(event.defaultPrevented, Boolean(conversion));
  assert.equal(window.location.href, pageHref);
  if (conversion) {
    conversions[0][2].event_callback();
    assert.equal(window.location.href, anchor.href);
    window.location.href = pageHref;
  }
}

async function testBoundClicks() {
  const south = loadPageBindings('south');
  const line = south.get('#southHeroBookingCta');
  const landing = fs.readFileSync(path.join(root, 'south/line/index.html'), 'utf8');
  assert.equal(line.href, landing.match(/id="metaLineHeroCta"[^>]*href="([^"]+)"/)[1]);
  await checkClick(line, 'click_booking_south', 'line', 'line_click', 'LINE', 'Lead', lineConversion);
  await checkClick(south.get('#southHeroCallCta'), 'click_call_south', 'call', 'click', 'PHONE', 'Contact', phoneConversion);
  await checkClick(south.get('#southHeroMapCta'), 'click_map_south', 'map', 'click', 'MAP', 'FindLocation');

  const calendar = loadPageBindings('booking').get('#bookingCalendarLink');
  assert.equal(new URL(calendar.href).hostname, 'calendar.app.google');
  await checkClick(calendar, 'click_booking_calendar', 'calendar_booking', 'click', '', 'Schedule');

  for (const variant of ['east', 'south', 'visit_home']) {
    const query = variant === 'visit_home' ? '' : '?store=' + variant;
    window.location = new URL('https://www.observe888.com/visit/' + query);
    const anchor = makeAnchor(calendar.href);
    const name = 'click_booking_' + variant;
    window.Observe888Tracker.bindTrackClick(anchor, { eventName: name, cta_type: 'booking' });
    anchor.href = line.href;
    await checkClick(anchor, name, 'line', 'line_click', 'LINE', 'Lead', lineConversion);
    anchor.href = calendar.href;
    await checkClick(anchor, name, 'booking', 'click', 'BOOKING', 'Schedule');
  }
}

testBoundClicks().then(() => {
  console.log('Meta Pixel and bound CTA tracking tests passed.');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
