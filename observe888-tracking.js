(function initObserve888Tracker() {
  const pageViewKeys = new Set();
  const attributionStorageKey = 'observe888_attribution_v1';
  const visitStorageKey = 'observe888_visit_id_v1';
  const visitorStorageKey = 'observe888_visitor_id_v1';
  const defaultAttributionMaxAgeDays = 30;

  function getConfig() {
    return window.OBSERVE888_TRACKING_CONFIG || {};
  }

  function getEndpoint() {
    return String(getConfig().endpoint || '').trim();
  }

  function getGoogleAdsConversionConfig() {
    const config = getConfig();
    return config.googleAdsConversion || {};
  }

  function getGoogleAnalyticsConfig() {
    const config = getConfig();
    return config.googleAnalytics || {};
  }

  function getGoogleAnalyticsMeasurementId() {
    return String(getGoogleAnalyticsConfig().measurementId || '').trim();
  }

  function getMetaPixelConfig() {
    const config = getConfig();
    return config.metaPixel || {};
  }

  function getMetaPixelId() {
    return String(getMetaPixelConfig().pixelId || '').trim();
  }

  function logDebug(message, payload) {
    const config = getConfig();
    if (!config.debug) {
      return;
    }
    console.debug('[Observe888Tracker]', message, payload || '');
  }

  function safeStorage(storageName) {
    try {
      return window[storageName] || null;
    } catch (error) {
      return null;
    }
  }

  function createId(prefix) {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return `${prefix}:${window.crypto.randomUUID()}`;
    }

    return `${prefix}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 12)}`;
  }

  function getStoredJson(storageName, key) {
    const storage = safeStorage(storageName);
    if (!storage) {
      return null;
    }

    try {
      const value = storage.getItem(key);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      return null;
    }
  }

  function setStoredJson(storageName, key, value) {
    const storage = safeStorage(storageName);
    if (!storage) {
      return;
    }

    try {
      storage.setItem(key, JSON.stringify(value));
    } catch (error) {
      // Storage may be blocked in private browsing.
    }
  }

  function removeStoredJson(storageName, key) {
    const storage = safeStorage(storageName);
    if (!storage) {
      return;
    }

    try {
      storage.removeItem(key);
    } catch (error) {
      // Storage may be blocked in private browsing.
    }
  }

  function getOrCreateStoredId(storageName, key, prefix) {
    const storage = safeStorage(storageName);
    const existingValue = storage ? String(storage.getItem(key) || '').trim() : '';
    if (existingValue) {
      return existingValue;
    }

    const nextValue = createId(prefix);
    if (storage) {
      try {
        storage.setItem(key, nextValue);
      } catch (error) {
        // Storage may be blocked in private browsing.
      }
    }
    return nextValue;
  }

  function getVisitId() {
    return getOrCreateStoredId('sessionStorage', visitStorageKey, 'visit');
  }

  function getVisitorId() {
    return getOrCreateStoredId('localStorage', visitorStorageKey, 'visitor');
  }

  function pickParam(params, names) {
    for (let index = 0; index < names.length; index += 1) {
      const value = String(params.get(names[index]) || '').trim();
      if (value) {
        return value;
      }
    }
    return '';
  }

  function getAttributionMaxAgeMs() {
    const config = getConfig();
    const days = Number(config.attributionMaxAgeDays || defaultAttributionMaxAgeDays);
    const safeDays = Number.isFinite(days) && days > 0 ? days : defaultAttributionMaxAgeDays;
    return safeDays * 24 * 60 * 60 * 1000;
  }

  function hasAttributionSignal(attribution) {
    return [
      'gclid',
      'gbraid',
      'wbraid',
      'campaign_id',
      'campaign_name',
      'ad_group_id',
      'keyword_text',
      'match_type',
      'device',
      'network',
      'creative',
      'placement',
      'traffic_source',
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_content',
      'utm_term'
    ].some((fieldName) => String(attribution[fieldName] || '').trim());
  }

  function readUrlAttribution() {
    const params = new URLSearchParams(window.location.search || '');
    const attribution = {
      gclid: pickParam(params, ['gclid']),
      gbraid: pickParam(params, ['gbraid']),
      wbraid: pickParam(params, ['wbraid']),
      campaign_id: pickParam(params, ['campaign_id', 'campaignid']),
      campaign_name: pickParam(params, ['campaign_name', 'utm_campaign']),
      ad_group_id: pickParam(params, ['ad_group_id', 'adgroupid']),
      ad_group_name: pickParam(params, ['ad_group_name', 'utm_adgroup']),
      keyword_text: pickParam(params, ['keyword_text', 'keyword', 'utm_term']),
      search_term: pickParam(params, ['search_term']),
      match_type: pickParam(params, ['match_type', 'matchtype']),
      device: pickParam(params, ['device']),
      network: pickParam(params, ['network']),
      creative: pickParam(params, ['creative']),
      placement: pickParam(params, ['placement']),
      traffic_source: pickParam(params, ['src', 'source', 'utm_source']),
      utm_source: pickParam(params, ['utm_source']),
      utm_medium: pickParam(params, ['utm_medium']),
      utm_campaign: pickParam(params, ['utm_campaign']),
      utm_content: pickParam(params, ['utm_content']),
      utm_term: pickParam(params, ['utm_term'])
    };

    if (!attribution.traffic_source && (attribution.gclid || attribution.gbraid || attribution.wbraid || attribution.campaign_id)) {
      attribution.traffic_source = 'google_ads';
    }

    if (!hasAttributionSignal(attribution)) {
      return null;
    }

    return Object.assign(attribution, {
      captured_at: new Date().toISOString(),
      landing_page_url: window.location.href,
      landing_page_path: window.location.pathname,
      landing_page_query: window.location.search || '',
      attribution_source: 'url'
    });
  }

  function readStoredAttribution() {
    const stored = getStoredJson('localStorage', attributionStorageKey);
    if (!stored || !stored.captured_at) {
      return null;
    }

    const capturedAt = new Date(stored.captured_at);
    if (Number.isNaN(capturedAt.getTime())) {
      removeStoredJson('localStorage', attributionStorageKey);
      return null;
    }

    if (Date.now() - capturedAt.getTime() > getAttributionMaxAgeMs()) {
      removeStoredJson('localStorage', attributionStorageKey);
      return null;
    }

    return Object.assign({}, stored, { attribution_source: 'stored' });
  }

  function getAttribution() {
    const urlAttribution = readUrlAttribution();
    if (urlAttribution) {
      setStoredJson('localStorage', attributionStorageKey, urlAttribution);
      return urlAttribution;
    }

    return readStoredAttribution() || { attribution_source: 'none' };
  }

  function inferEventType(eventName, extra) {
    const normalizedName = String(eventName || '').trim().toLowerCase();
    const eventCategory = String(extra && extra.event_category || '').trim().toLowerCase();
    const ctaType = String(extra && extra.cta_type || '').trim().toLowerCase();

    if (eventCategory === 'page_view' || normalizedName.startsWith('page_view')) {
      return 'page_view';
    }
    if (ctaType === 'line') {
      return 'line_click';
    }
    if (['call', 'map', 'map_external', 'directions', 'booking', 'calendar_booking', 'form', 'visit'].includes(ctaType)) {
      return 'click';
    }
    if (normalizedName.startsWith('click_line')) {
      return 'line_click';
    }
    if (normalizedName.startsWith('click_call')
      || normalizedName.startsWith('click_map')
      || normalizedName.startsWith('click_booking')
      || normalizedName.startsWith('click_form')
      || normalizedName.startsWith('click_visit')) {
      return 'click';
    }
    if (eventCategory === 'cta_click' || normalizedName.startsWith('click_')) {
      return 'click';
    }
    return '';
  }

  function inferContactChannel(extra) {
    const ctaType = String(extra && extra.cta_type || '').trim().toLowerCase();
    if (ctaType === 'line') return 'LINE';
    if (ctaType === 'call') return 'PHONE';
    if (['map', 'map_external', 'directions'].includes(ctaType)) return 'MAP';
    if (ctaType === 'booking' || ctaType === 'calendar_booking') return 'BOOKING';
    if (ctaType === 'form') return 'FORM';
    if (ctaType === 'visit') return 'VISIT';
    return '';
  }

  function buildLeadKey(attribution, visitId) {
    if (attribution.gclid) return `gclid:${attribution.gclid}`;
    if (attribution.gbraid) return `gbraid:${attribution.gbraid}`;
    if (attribution.wbraid) return `wbraid:${attribution.wbraid}`;
    if (!visitId) return '';
    return String(visitId).startsWith('visit:') ? visitId : `visit:${visitId}`;
  }

  function buildPayload(eventName, extra) {
    const config = getConfig();
    const bodyDataset = document.body ? document.body.dataset : {};
    const attribution = getAttribution();
    const visitId = getVisitId();
    const visitorId = getVisitorId();
    const eventType = inferEventType(eventName, extra);
    const contactChannel = inferContactChannel(extra);

    return Object.assign(
      {
        event_name: eventName,
        event_type: eventType,
        lead_key: buildLeadKey(attribution, visitId),
        visit_id: visitId,
        visitor_id: visitorId,
        source_name: String(config.sourceName || 'observe888_public'),
        site_name: String(config.siteName || 'observe888-visit-hub'),
        occurred_at: new Date().toISOString(),
        page_title: document.title || '',
        page_url: window.location.href,
        page_path: window.location.pathname,
        page_query: window.location.search || '',
        referrer: document.referrer || '',
        entry_mode: bodyDataset.entryMode || '',
        entry_variant: bodyDataset.entryVariant || '',
        viewport_width: window.innerWidth || 0,
        viewport_height: window.innerHeight || 0,
        contact_channel: contactChannel,
        attribution_source: attribution.attribution_source || 'none',
        gclid: attribution.gclid || '',
        gbraid: attribution.gbraid || '',
        wbraid: attribution.wbraid || '',
        campaign_id: attribution.campaign_id || '',
        campaign_name: attribution.campaign_name || '',
        ad_group_id: attribution.ad_group_id || '',
        ad_group_name: attribution.ad_group_name || '',
        keyword_text: attribution.keyword_text || '',
        search_term: attribution.search_term || '',
        match_type: attribution.match_type || '',
        device: attribution.device || '',
        network: attribution.network || '',
        creative: attribution.creative || '',
        placement: attribution.placement || '',
        traffic_source: attribution.traffic_source || '',
        utm_source: attribution.utm_source || '',
        utm_medium: attribution.utm_medium || '',
        utm_campaign: attribution.utm_campaign || '',
        utm_content: attribution.utm_content || '',
        utm_term: attribution.utm_term || '',
        landing_page_url: attribution.landing_page_url || '',
        landing_page_path: attribution.landing_page_path || '',
        landing_page_query: attribution.landing_page_query || '',
        attribution_captured_at: attribution.captured_at || ''
      },
      extra || {}
    );
  }

  function sendPayload(payload) {
    const endpoint = getEndpoint();
    if (!endpoint) {
      logDebug('skip send: endpoint not configured', payload);
      return Promise.resolve(false);
    }

    const body = JSON.stringify(payload);

    if (navigator.sendBeacon) {
      try {
        const sent = navigator.sendBeacon(endpoint, new Blob([body], { type: 'text/plain;charset=UTF-8' }));
        if (sent) {
          logDebug('sendBeacon sent', payload);
          return Promise.resolve(true);
        }
      } catch (error) {
        logDebug('sendBeacon failed', error && error.message ? error.message : error);
      }
    }

    return fetch(endpoint, {
      method: 'POST',
      mode: 'no-cors',
      keepalive: true,
      headers: {
        'Content-Type': 'text/plain;charset=UTF-8'
      },
      body
    })
      .then(() => {
        logDebug('fetch sent', payload);
        return true;
      })
      .catch((error) => {
        logDebug('fetch failed', error && error.message ? error.message : error);
        return false;
      });
  }

  function ensureGtag(tagId, datasetName) {
    const normalizedTagId = String(tagId || '').trim();
    if (!normalizedTagId) {
      return false;
    }

    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function gtag() {
      window.dataLayer.push(arguments);
    };

    if (!document.querySelector(`script[${datasetName}="${normalizedTagId}"]`)) {
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(normalizedTagId)}`;
      script.setAttribute(datasetName, normalizedTagId);
      document.head.appendChild(script);
    }

    if (!window.__observe888GtagInitialized) {
      window.gtag('js', new Date());
      window.__observe888GtagInitialized = true;
    }

    return typeof window.gtag === 'function';
  }

  function ensureGoogleAdsTag() {
    const conversionConfig = getGoogleAdsConversionConfig();
    const conversionId = String(conversionConfig.conversionId || '').trim();
    if (!ensureGtag(conversionId, 'data-observe888-google-ads')) {
      return false;
    }

    if (!window.__observe888GoogleAdsConfigured) {
      window.gtag('config', conversionId);
      window.__observe888GoogleAdsConfigured = true;
    }

    return typeof window.gtag === 'function';
  }

  function ensureGoogleAnalyticsTag() {
    const measurementId = getGoogleAnalyticsMeasurementId();
    if (!ensureGtag(measurementId, 'data-observe888-google-analytics')) {
      return false;
    }

    if (!window.__observe888GoogleAnalyticsConfigured) {
      window.gtag('config', measurementId);
      window.__observe888GoogleAnalyticsConfigured = true;
    }

    return typeof window.gtag === 'function';
  }

  function ensureMetaPixel() {
    const pixelId = getMetaPixelId();
    if (!pixelId) {
      return false;
    }

    if (typeof window.fbq !== 'function') {
      const fbq = function fbq() {
        if (fbq.callMethod) {
          fbq.callMethod.apply(fbq, arguments);
          return;
        }
        fbq.queue.push(arguments);
      };
      fbq.push = fbq;
      fbq.loaded = true;
      fbq.version = '2.0';
      fbq.queue = [];
      window.fbq = fbq;
      window._fbq = fbq;
    }

    if (!document.querySelector('script[data-observe888-meta-pixel]')) {
      const script = document.createElement('script');
      script.async = true;
      script.src = 'https://connect.facebook.net/en_US/fbevents.js';
      script.setAttribute('data-observe888-meta-pixel', pixelId);
      document.head.appendChild(script);
    }

    if (!window.__observe888MetaPixelInitialized) {
      window.fbq('init', pixelId);
      window.fbq('track', 'PageView');
      window.__observe888MetaPixelInitialized = true;
    }

    return typeof window.fbq === 'function';
  }

  function getMetaPixelEvent(eventName, extra, payload) {
    const normalizedName = String(eventName || '').trim().toLowerCase();
    const ctaType = String(extra && extra.cta_type || payload && payload.cta_type || '').trim().toLowerCase();
    const contactChannel = String(payload && payload.contact_channel || '').trim().toUpperCase();

    if (ctaType === 'line') {
      // Meta suppresses unverified custom events. Keep the first-party/GA event
      // name as click_line_* while reporting the verified standard Lead event
      // to Meta so LINE clicks can be used for delivery optimization.
      return { method: 'track', name: 'Lead' };
    }
    if (ctaType === 'call') {
      return { method: 'track', name: 'Contact' };
    }
    if (['booking', 'calendar_booking', 'form'].includes(ctaType)) {
      return { method: 'track', name: 'Schedule' };
    }
    if (['map', 'map_external', 'directions', 'visit'].includes(ctaType)) {
      return { method: 'track', name: 'FindLocation' };
    }
    if (contactChannel === 'LINE' || normalizedName.startsWith('click_line')) return { method: 'track', name: 'Lead' };
    if (contactChannel === 'PHONE' || normalizedName.startsWith('click_call')) return { method: 'track', name: 'Contact' };
    if (['BOOKING', 'FORM'].includes(contactChannel) || normalizedName.startsWith('click_booking') || normalizedName.startsWith('click_form')) {
      return { method: 'track', name: 'Schedule' };
    }
    if (['MAP', 'VISIT'].includes(contactChannel) || normalizedName.startsWith('click_map') || normalizedName.startsWith('click_visit')) {
      return { method: 'track', name: 'FindLocation' };
    }
    return null;
  }

  function reportMetaPixelEvent(eventName, extra, payload) {
    const metaEvent = getMetaPixelEvent(eventName, extra, payload);
    if (!metaEvent || !ensureMetaPixel()) {
      return false;
    }

    window.fbq(metaEvent.method, metaEvent.name, {
      content_name: eventName,
      content_category: payload.cta_type || payload.contact_channel || 'cta',
      store: payload.store || '',
      page_role: payload.page_role || '',
      cta_position: payload.cta_position || '',
      campaign_name: payload.campaign_name || '',
      campaign_content: payload.utm_content || ''
    });
    logDebug('meta pixel event sent', {
      eventName,
      metaEventName: metaEvent.name,
      metaEventMethod: metaEvent.method,
      pixelId: getMetaPixelId()
    });
    return true;
  }

  function getGoogleAdsSendTo(eventName, extra, payload) {
    const conversionConfig = getGoogleAdsConversionConfig();
    const sendTo = conversionConfig.sendTo || {};
    const normalizedName = String(eventName || '').trim().toLowerCase();
    const ctaType = String(extra && extra.cta_type || payload && payload.cta_type || '').trim().toLowerCase();
    const contactChannel = String(payload && payload.contact_channel || '').trim().toUpperCase();

    if (ctaType === 'line') {
      return String(sendTo.line_click || '').trim();
    }
    if (ctaType === 'call') {
      return String(sendTo.phone_click || '').trim();
    }
    if (['map', 'map_external', 'directions', 'visit', 'booking', 'calendar_booking', 'form'].includes(ctaType)) return '';
    if (contactChannel === 'LINE' || normalizedName.startsWith('click_line')) return String(sendTo.line_click || '').trim();
    if (contactChannel === 'PHONE' || normalizedName.startsWith('click_call')) return String(sendTo.phone_click || '').trim();
    return '';
  }

  function reportGoogleAdsConversion(eventName, extra, payload, callback) {
    const sendTo = getGoogleAdsSendTo(eventName, extra, payload);
    if (!sendTo || !ensureGoogleAdsTag()) {
      if (typeof callback === 'function') {
        callback();
      }
      return false;
    }

    let callbackDone = false;
    const done = () => {
      if (callbackDone) {
        return;
      }
      callbackDone = true;
      if (typeof callback === 'function') {
        callback();
      }
    };

    window.gtag('event', 'conversion', {
      send_to: sendTo,
      event_callback: done,
      event_timeout: 1000
    });
    window.setTimeout(done, 1100);
    logDebug('google ads conversion sent', { eventName, send_to: sendTo });
    return true;
  }

  function reportGoogleAnalyticsEvent(eventName, extra, payload) {
    if (!ensureGoogleAnalyticsTag()) {
      return false;
    }

    window.gtag('event', eventName, {
      event_category: payload.event_category || 'observe888',
      event_label: payload.cta_position || payload.page_role || payload.page_path || '',
      link_url: payload.href || '',
      page_title: payload.page_title || '',
      page_location: payload.page_url || '',
      page_path: payload.page_path || '',
      cta_type: payload.cta_type || '',
      cta_position: payload.cta_position || '',
      contact_channel: payload.contact_channel || '',
      store: payload.store || '',
      page_role: payload.page_role || '',
      traffic_source: payload.traffic_source || '',
      campaign_id: payload.campaign_id || '',
      campaign_name: payload.campaign_name || ''
    });
    logDebug('google analytics event sent', { eventName, measurementId: getGoogleAnalyticsMeasurementId() });
    return true;
  }

  function track(eventName, extra, options) {
    const payload = buildPayload(eventName, extra);
    const result = sendPayload(payload);
    reportGoogleAnalyticsEvent(eventName, extra, payload);
    reportGoogleAdsConversion(eventName, extra, payload, options && options.googleAdsCallback);
    reportMetaPixelEvent(eventName, extra, payload);
    return result;
  }

  function trackPageView(eventName, extra) {
    const pageKey = [eventName, window.location.pathname, window.location.search].join('::');
    if (pageViewKeys.has(pageKey)) {
      return Promise.resolve(false);
    }

    pageViewKeys.add(pageKey);
    return track(eventName, Object.assign({ event_category: 'page_view' }, extra || {}));
  }

  function bindTrackClick(element, options) {
    if (!element || element.dataset.observeBound === '1') {
      return;
    }

    const eventName = String(options && options.eventName || '').trim();
    const payloadOptions = Object.assign({}, options || {});
    const autoClassified = payloadOptions.__observeAutoClassified === true;
    if (!eventName) {
      return;
    }

    delete payloadOptions.eventName;
    delete payloadOptions.__observeAutoClassified;

    element.dataset.observeBound = '1';
    element.addEventListener('click', (event) => {
      const payloadOptionsForClick = Object.assign({
        event_category: 'cta_click',
        store: '',
        page_role: '',
        cta_type: '',
        cta_position: '',
        href: element.href || ''
      }, payloadOptions);
      const classified = classifyCta(element);
      payloadOptionsForClick.href = element.href || '';
      if (classified) {
        if (autoClassified || ['line', 'call', 'map', 'directions'].includes(classified.cta_type)
          || (classified.cta_type === 'visit' && ['map', 'directions'].includes(payloadOptionsForClick.cta_type))) {
          payloadOptionsForClick.cta_type = classified.cta_type;
        }
        if (autoClassified || !Object.prototype.hasOwnProperty.call(payloadOptions, 'store')) {
          payloadOptionsForClick.store = classified.store;
        }
        if (autoClassified) payloadOptionsForClick.page_role = classified.page_role;
      }
      if (payloadOptionsForClick.cta_position === 'persistent_nav'
        && payloadOptionsForClick.page_role === 'observe_geo_home') {
        payloadOptionsForClick.page_role = inferReportedPageRole();
      }
      const href = String(element.href || '').trim();
      const target = String(element.target || '').trim().toLowerCase();
      const shouldDelayNavigation = Boolean(
        href
        && target !== '_blank'
        && getGoogleAdsSendTo(eventName, payloadOptionsForClick)
      );

      if (!shouldDelayNavigation) {
        track(eventName, payloadOptionsForClick);
        return;
      }

      event.preventDefault();
      let navigated = false;
      const navigate = () => {
        if (navigated) {
          return;
        }
        navigated = true;
        window.location.href = href;
      };
      track(eventName, payloadOptionsForClick, { googleAdsCallback: navigate });
      window.setTimeout(navigate, 1200);
    });
  }

  function runWhenReady(callback) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', callback, { once: true });
      return;
    }
    callback();
  }

  function normalizePath(pathname) {
    const path = String(pathname || '').replace(/\/index\.html$/, '/');
    return /\/[^/.]+$/.test(path) ? path + '/' : path;
  }

  function getUrlFromHref(href) {
    try {
      return new URL(href, window.location.href);
    } catch (error) {
      return null;
    }
  }

  function inferStoreFromElement(element, url) {
    const closestStore = element && typeof element.closest === 'function'
      ? element.closest('[data-store]')
      : null;
    const closestStoreValue = closestStore && closestStore.dataset ? closestStore.dataset.store : '';
    const bodyDataset = document.body ? document.body.dataset : {};
    const path = normalizePath(url && url.pathname || window.location.pathname).toLowerCase();
    const params = url ? url.searchParams : new URLSearchParams(window.location.search || '');
    const storeParam = String(params.get('store') || '').trim().toLowerCase();

    if (storeParam) return storeParam;
    if (closestStoreValue) return String(closestStoreValue).trim().toLowerCase();
    if (bodyDataset.store) return String(bodyDataset.store).trim().toLowerCase();
    if (bodyDataset.entryVariant && ['south', 'east', 'north'].includes(String(bodyDataset.entryVariant).trim().toLowerCase())) {
      return String(bodyDataset.entryVariant).trim().toLowerCase();
    }
    if (path.includes('/south/')) return 'south';
    if (path.includes('/east/')) return 'east';
    if (path.includes('/north/')) return 'north';
    return '';
  }

  // Keep the legacy inference above for existing event names. This value is
  // reported separately and only names a store when the context is clear.
  function inferReportedStore(element, url) {
    const aliases = {
      south: 'south', southstore: 'south', southstudio: 'south',
      east: 'east', eastshop: 'east', eaststudio: 'east'
    };
    const normalizeStore = (value) => {
      const key = String(value || '').trim().toLowerCase();
      return Object.prototype.hasOwnProperty.call(aliases, key) ? aliases[key] : '';
    };
    const currentUrl = getUrlFromHref(window.location.href);
    const isInternal = url && currentUrl && url.origin === currentUrl.origin;
    const targetPath = normalizePath(url && url.pathname).toLowerCase();
    if (isInternal) {
      let values = url.searchParams.getAll('store');
      if (targetPath === '/visit/') {
        values = values.concat(url.searchParams.getAll('location')).filter((value) => value.trim());
      }
      if (values.length) {
        const stores = values.map(normalizeStore);
        return stores.every((store) => store && store === stores[0]) ? stores[0] : '';
      }
    }

    const markedElement = element && typeof element.closest === 'function'
      ? element.closest('[data-cta-store]')
      : element;
    const markedStore = markedElement && markedElement.dataset ? markedElement.dataset.ctaStore : undefined;
    if (markedStore !== undefined) return normalizeStore(markedStore);

    if (isInternal && ['/visit/', '/booking/'].includes(targetPath)) return '';
    const closestStore = element && typeof element.closest === 'function' ? element.closest('[data-store]') : null;
    const closestStoreValue = closestStore && closestStore.dataset ? closestStore.dataset.store : '';
    if (closestStoreValue) return normalizeStore(closestStoreValue);
    const bodyDataset = document.body ? document.body.dataset : {};
    if (bodyDataset.store) return normalizeStore(bodyDataset.store);
    const entryStore = normalizeStore(bodyDataset.entryVariant);
    if (entryStore) return entryStore;
    const currentPath = normalizePath(window.location.pathname).toLowerCase();
    if (currentPath === '/south/') return 'south';
    if (currentPath === '/east/') return 'east';
    return '';
  }

  function inferPageRoleFromLocation() {
    const bodyDataset = document.body ? document.body.dataset : {};
    const path = normalizePath(window.location.pathname).toLowerCase();
    if (bodyDataset.pageRole) return bodyDataset.pageRole;
    if (path.includes('/booking/')) return 'booking';
    if (path.includes('/visit/')) return 'visit';
    if (path.includes('/south/pricing/')) return 'south_pricing';
    if (path.includes('/south/')) return 'south_location';
    if (path.includes('/east/')) return 'east_location';
    if (path === '/comics/') return 'comics';
    if (path.includes('/services/')) return 'service_page';
    if (path.includes('/notes/') && !path.endsWith('/notes/')) return 'note_article';
    if (path.includes('/notes/')) return 'notes_index';
    if (path.includes('/contact/')) return 'contact';
    if (path.includes('/faq/')) return 'faq';
    if (path.includes('/about/')) return 'about';
    return 'observe_geo_home';
  }

  function inferReportedPageRole() {
    const bodyDataset = document.body ? document.body.dataset : {};
    if (bodyDataset.pageRole) return bodyDataset.pageRole;
    const path = normalizePath(window.location.pathname).toLowerCase();
    if (path.includes('/south/pricing/')) return 'shared_pricing';
    if (path.includes('/shorts/')) return 'social_shorts_entry';
    if (path === '/privacy/') return 'privacy';
    if (path === '/data-deletion/') return 'data_deletion';
    return inferPageRoleFromLocation();
  }

  function classifyCta(element) {
    const href = String(element && element.getAttribute('href') || '').trim();
    if (!href || href.startsWith('#') || href.toLowerCase().startsWith('javascript:')) {
      return null;
    }

    const url = getUrlFromHref(href);
    if (!url) {
      return null;
    }

    const absoluteHref = url.toString();
    const normalizedHref = absoluteHref.toLowerCase();
    const path = normalizePath(url.pathname).toLowerCase();
    const host = url.hostname.toLowerCase();
    const label = String(element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    let ctaType = '';
    let eventPrefix = '';

    if (normalizedHref.startsWith('tel:')) {
      ctaType = 'call';
      eventPrefix = 'click_call';
    } else if (host.includes('liff.line.me') || host.includes('line.me') || host.includes('lin.ee')) {
      ctaType = 'line';
      eventPrefix = 'click_line';
    } else if ((host.includes('maps.google.') || (host.includes('google.com') && path.includes('/maps')) || host === 'maps.app.goo.gl')) {
      ctaType = normalizedHref.includes('/dir/') || normalizedHref.includes('directions') ? 'directions' : 'map';
      eventPrefix = 'click_map';
    } else if (host.includes('docs.google.com') && path.includes('/forms/')) {
      ctaType = 'form';
      eventPrefix = 'click_form';
    } else if (path.includes('/booking/')) {
      ctaType = 'booking';
      eventPrefix = 'click_booking';
    } else if (path.includes('/visit/')) {
      ctaType = 'visit';
      eventPrefix = 'click_visit';
    }

    if (!ctaType) {
      return null;
    }

    const legacyStore = inferStoreFromElement(element, url);
    const legacyPageRole = inferPageRoleFromLocation();
    const store = inferReportedStore(element, url);
    const pageRole = inferReportedPageRole();
    const eventSuffix = legacyStore || legacyPageRole || 'site';

    return {
      eventName: `${eventPrefix}_${eventSuffix}`,
      href: absoluteHref,
      cta_type: ctaType,
      cta_position: element.dataset.ctaPosition || element.id || String(element.className || '').trim() || 'auto',
      cta_label: label,
      store,
      page_role: pageRole
    };
  }

  function autoBindCtaLinks() {
    const config = getConfig();
    if (config.autoTrackCta === false) {
      return;
    }

    Array.from(document.querySelectorAll('a[href]')).forEach((anchor) => {
      if (anchor.dataset.observeBound === '1' || anchor.dataset.observeAutoTrack === '0') {
        return;
      }

      const classified = classifyCta(anchor);
      if (!classified) {
        return;
      }

      bindTrackClick(anchor, Object.assign({}, classified, { __observeAutoClassified: true }));
    });
  }

  ensureGoogleAdsTag();
  ensureGoogleAnalyticsTag();
  ensureMetaPixel();
  runWhenReady(autoBindCtaLinks);

  window.Observe888Tracker = {
    track,
    trackPageView,
    bindTrackClick,
    autoBindCtaLinks,
    isConfigured() {
      return Boolean(getEndpoint());
    }
  };
})();
