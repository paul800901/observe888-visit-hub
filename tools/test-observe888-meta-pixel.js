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
    getAttribute(name) { return this[name]; },
    closest(selector) {
      if (selector === '[data-cta-store]' && this.dataset.ctaStore !== undefined) return this;
      if (selector === '[data-store]' && this.dataset.store !== undefined) return this;
      return null;
    }
  });
}

function loadPageBindings(page, query = '') {
  const html = fs.readFileSync(path.join(root, page, 'index.html'), 'utf8');
  window.location = new URL('https://www.observe888.com/' + page + '/' + query);
  document.body.dataset = page === 'booking' ? { pageRole: 'booking' } : {};
  const anchors = new Map();
  for (const [tag, id] of html.matchAll(/<a\b[^>]*\bid="([^"]+)"[^>]*>/g)) {
    const href = tag.match(/\bhref="([^"]+)"/)[1];
    const target = tag.match(/\btarget="([^"]+)"/)?.[1];
    anchors.set('#' + id, makeAnchor(new URL(href, window.location).href, target));
  }
  const storeHint = { textContent: '' };
  document.querySelector = (selector) => selector === '#bookingStoreHint' ? storeHint : anchors.get(selector) || null;
  for (const [, script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    vm.runInContext(script, context);
  }
  return anchors;
}

async function checkClick(anchor, name, type, eventType, channel, metaEvent, conversion, expected = {}) {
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
  for (const [key, value] of Object.entries(expected)) assert.equal(payload[key], value, `${name}: ${key}`);
  const gaEvents = gtagCalls.filter(([method, event]) => method === 'event' && event === name);
  assert.equal(gaEvents.length, 1, name);
  assert.equal(gaEvents[0][2].cta_type, type);
  if ('store' in expected) assert.equal(gaEvents[0][2].store, expected.store);
  if ('page_role' in expected) assert.equal(gaEvents[0][2].page_role, expected.page_role);
  assert.deepEqual(pixelCalls.map(([method, event]) => [method, event]), [['track', metaEvent]]);
  const conversions = gtagCalls.filter(([method, event]) => method === 'event' && event === 'conversion');
  assert.deepEqual(conversions.map(([, , params]) => params.send_to), conversion ? [conversion] : []);
  const delayed = Boolean(conversion && anchor.target !== '_blank');
  assert.equal(event.defaultPrevented, delayed);
  assert.equal(window.location.href, pageHref);
  if (delayed) {
    conversions[0][2].event_callback();
    assert.equal(window.location.href, anchor.href);
    window.location.href = pageHref;
  }
  return payload;
}

async function testBoundClicks() {
  const south = loadPageBindings('south');
  const line = south.get('#southHeroBookingCta');
  const landing = fs.readFileSync(path.join(root, 'south/line/index.html'), 'utf8');
  assert.equal(line.href, landing.match(/id="metaLineHeroCta"[^>]*href="([^"]+)"/)[1]);
  await checkClick(line, 'click_booking_south', 'line', 'line_click', 'LINE', 'Lead', lineConversion, { store: 'south' });
  await checkClick(south.get('#southHeroCallCta'), 'click_call_south', 'call', 'click', 'PHONE', 'Contact', phoneConversion, { store: 'south' });
  await checkClick(south.get('#southHeroMapCta'), 'click_map_south', 'map', 'click', 'MAP', 'FindLocation', null, { store: 'south' });

  const booking = loadPageBindings('booking', '?store=east&utm_source=shorts_test&utm_medium=social');
  const calendar = booking.get('#bookingCalendarLink');
  assert.equal(new URL(calendar.href).hostname, 'calendar.app.google');
  await checkClick(booking.get('#bookingLineLink'), 'click_line_booking', 'line', 'line_click', 'LINE', 'Lead', lineConversion,
    { store: 'east', traffic_source: 'shorts_test' });
  assert.match(booking.get('#bookingPhoneLink').textContent, /東區到店詢問/);
  await checkClick(booking.get('#bookingPhoneLink'), 'click_call_east', 'call', 'click', 'PHONE', 'Contact', phoneConversion, { store: 'east' });
  await checkClick(calendar, 'click_booking_calendar', 'calendar_booking', 'click', 'BOOKING', 'Schedule', null,
    { store: 'east', traffic_source: 'shorts_test' });

  const southBooking = loadPageBindings('booking', '?store=south');
  await checkClick(southBooking.get('#bookingPhoneLink'), 'click_call_south', 'call', 'click', 'PHONE', 'Contact', phoneConversion, { store: 'south' });

  const widget = fs.readFileSync(path.join(root, 'observe888-location-widget-snippet.html'), 'utf8');
  const locatorScript = widget.match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const store of ['east', 'south']) {
    window.location = new URL('https://www.observe888.com/visit/?store=' + store);
    document.body.dataset = { entryVariant: store };
    const fields = new Map();
    const locator = { querySelector(selector) {
      if (!fields.has(selector)) fields.set(selector, makeAnchor(''));
      return fields.get(selector);
    } };
    const phone = locator.querySelector('#observeLocatorPhone');
    phone.href = 'tel:0973728670';
    const map = locator.querySelector('#observeLocatorPrimaryMap');
    map.target = '_blank';
    document.currentScript = { closest: () => ({ querySelector: () => locator }) };
    vm.runInContext(locatorScript, context);
    const expected = { store, page_role: 'locator_widget', cta_position: 'locator_actions' };
    await checkClick(locator.querySelector('#observeLocatorLineCta'), 'click_line_' + store,
      'line', 'line_click', 'LINE', 'Lead', lineConversion, expected);
    await checkClick(phone, 'click_call_' + store, 'call', 'click', 'PHONE', 'Contact', phoneConversion, expected);
    await checkClick(map, 'click_map_' + store, 'map', 'click', 'MAP', 'FindLocation', null, expected);
  }
  delete document.currentScript;
  document.body.dataset = {};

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

async function testAutoClicks() {
  async function autoClick(page, href, name, type, channel, meta, conversion, expected, dataset = {}, body = {}) {
    window.location = new URL('https://www.observe888.com' + page);
    document.body.dataset = body;
    const anchor = makeAnchor(href);
    Object.assign(anchor.dataset, dataset);
    document.querySelectorAll = () => [anchor];
    window.Observe888Tracker.autoBindCtaLinks();
    return checkClick(anchor, name, type, type === 'line' ? 'line_click' : 'click', channel, meta, conversion, expected);
  }

  await autoClick('/south/', 'tel:0973728670', 'click_call_south_location', 'call', 'PHONE', 'Contact', phoneConversion,
    { store: 'south', page_role: 'south_location' });
  await autoClick('/south/', 'https://line.me/ti/p/~@483yvmiw', 'click_line_south_location', 'line', 'LINE', 'Lead', lineConversion,
    { store: 'south', page_role: 'south_location' });
  await autoClick('/east/', 'https://line.me/ti/p/~@483yvmiw', 'click_line_east', 'line', 'LINE', 'Lead', lineConversion,
    { store: 'east', page_role: 'east_location' }, {}, { store: 'east' });
  for (const store of ['south', 'east']) {
    await autoClick('/', 'https://www.google.com/maps/search/?api=1', 'click_map_observe_geo_home', 'map', 'MAP', 'FindLocation', null,
      { store, page_role: 'observe_geo_home' }, { ctaStore: store });
  }
  await autoClick('/', 'https://www.observe888.com/visit/?location=east', 'click_visit_observe_geo_home', 'visit', 'VISIT', 'FindLocation', null,
    { store: 'east' });
  await autoClick('/', 'https://www.observe888.com/visit/?store=studio', 'click_visit_studio', 'visit', 'VISIT', 'FindLocation', null,
    { store: '' });
  for (const invalid of ['constructor', 'toString', '__proto__']) {
    await autoClick('/', 'https://www.observe888.com/visit/?store=' + invalid, 'click_visit_' + invalid.toLowerCase(), 'visit', 'VISIT', 'FindLocation', null,
      { store: '' });
  }
  await autoClick('/', 'https://www.observe888.com/visit/?store=east&location=south', 'click_visit_east', 'visit', 'VISIT', 'FindLocation', null,
    { store: '' });
  await autoClick('/', 'https://www.observe888.com/booking/?store=east&location=south', 'click_booking_east', 'booking', 'BOOKING', 'Schedule', null,
    { store: 'east' });
  await autoClick('/east/', 'https://www.observe888.com/booking/', 'click_booking_east', 'booking', 'BOOKING', 'Schedule', null,
    { store: '' }, {}, { store: 'east' });
  await autoClick('/shorts/?utm_source=shorts_auto', 'https://line.me/ti/p/~@483yvmiw', 'click_line_observe_geo_home', 'line', 'LINE', 'Lead', lineConversion,
    { store: '', page_role: 'social_shorts_entry', traffic_source: 'shorts_auto' });
  await autoClick('/south/pricing/', 'https://line.me/ti/p/~@483yvmiw', 'click_line_south_pricing', 'line', 'LINE', 'Lead', lineConversion,
    { store: '', page_role: 'shared_pricing' });
  await autoClick('/privacy/', 'https://www.observe888.com/visit/', 'click_visit_observe_geo_home', 'visit', 'VISIT', 'FindLocation', null,
    { store: '', page_role: 'privacy' });

  window.location = new URL('https://www.observe888.com/');
  document.body.dataset = {};
  const visit = makeAnchor('https://www.observe888.com/visit/?store=south');
  window.Observe888Tracker.bindTrackClick(visit, { eventName: 'click_visit_home_hero', cta_type: 'map', page_role: 'observe_geo_home' });
  await checkClick(visit, 'click_visit_home_hero', 'visit', 'click', 'VISIT', 'FindLocation', null, { store: 'south' });

  const changing = makeAnchor('https://line.me/ti/p/~@483yvmiw');
  document.querySelectorAll = () => [changing];
  window.Observe888Tracker.autoBindCtaLinks();
  changing.href = 'https://www.google.com/maps/search/?api=1';
  await checkClick(changing, 'click_line_observe_geo_home', 'map', 'click', 'MAP', 'FindLocation', null, { store: '' });
  document.querySelectorAll = () => [];
}

testBoundClicks().then(testAutoClicks).then(() => {
  console.log('Meta Pixel and bound CTA tracking tests passed.');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
