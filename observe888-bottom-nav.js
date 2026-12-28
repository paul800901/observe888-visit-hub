(function () {
  if (document.querySelector('[data-observe-bottom-nav]')) {
    return;
  }

  const script = document.currentScript || Array.from(document.scripts).find((item) => {
    return item.src && item.src.indexOf('observe888-bottom-nav.js') !== -1;
  });

  if (!script || !script.src) {
    return;
  }

  const rootUrl = new URL('.', script.src);
  const currentPath = window.location.pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');

  const icons = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="m3 11 9-8 9 8"></path><path d="M5 10v10h14V10"></path><path d="M9 20v-6h6v6"></path></svg>',
    notes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M6 3h9l3 3v15H6z"></path><path d="M14 3v4h4"></path><path d="M8.5 11h7"></path><path d="M8.5 15h7"></path></svg>',
    pricing: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M5 12h1m12 0h1"/></svg>',
    booking: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"></rect><path d="M8 3v4"></path><path d="M16 3v4"></path><path d="M4 10h16"></path><path d="m9 15 2 2 4-4"></path></svg>',
    visit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0"></path></svg>'
  };

  const items = [
    { key: 'home', label: '首頁', href: './', eventName: 'click_bottom_nav_home' },
    { key: 'pricing', label: '費用', href: 'south/pricing/', eventName: 'click_bottom_nav_pricing' },
    { key: 'visit', label: '店點', href: 'visit/', eventName: 'click_bottom_nav_visit' },
    { key: 'notes', label: '筆記', href: 'notes/', eventName: 'click_bottom_nav_notes' },
    { key: 'booking', label: '預約', href: 'booking/', eventName: 'click_bottom_nav_booking', highlight: true }
  ];

  function inferActiveKey() {
    const path = currentPath;
    if (path === '/south/pricing/') return 'pricing';
    if (['/visit/', '/east/', '/south/', '/contact/'].includes(path)) return 'visit';
    if (path.startsWith('/notes/')) return 'notes';
    if (path === '/booking/') return 'booking';
    return path === rootUrl.pathname ? 'home' : '';
  }

  function inferPageRole() {
    const bodyRole = document.body && document.body.dataset ? document.body.dataset.pageRole : '';
    if (bodyRole) return bodyRole;
    if (currentPath.indexOf('/booking/') !== -1) return 'booking';
    if (currentPath.indexOf('/notes/') !== -1 && !currentPath.endsWith('/notes/')) return 'note_article';
    if (currentPath.indexOf('/notes/') !== -1) return 'notes_index';
    if (currentPath.indexOf('/faq/') !== -1) return 'faq';
    if (currentPath.indexOf('/about/') !== -1) return 'about';
    return 'observe_geo_home';
  }

  function bindTracking(anchor, item) {
    const tracker = window.Observe888Tracker;
    if (!tracker || typeof tracker.bindTrackClick !== 'function') {
      return;
    }

    tracker.bindTrackClick(anchor, {
      eventName: item.eventName,
      page_role: inferPageRole(),
      cta_type: item.key === 'booking' ? 'booking' : 'internal_nav',
      cta_position: 'persistent_nav',
      nav_target: item.key
    });
  }

  const activeKey = inferActiveKey();
  const nav = document.createElement('nav');
  nav.className = 'observe-bottom-nav';
  nav.dataset.observeBottomNav = '1';
  nav.setAttribute('aria-label', '手機導覽');

  items.forEach((item) => {
    const anchor = document.createElement('a');
    anchor.className = 'observe-bottom-nav__item';
    if (item.highlight) {
      anchor.className += ' observe-bottom-nav__item--booking';
    }
    const onBooking = item.key === 'booking' && activeKey === 'booking';
    anchor.href = onBooking ? '#bookingLineLink' : new URL(item.href, rootUrl).href;
    if (onBooking) anchor.setAttribute('aria-label', '預約，回到官方 LINE 按鈕');
    if (item.key === 'booking' && !onBooking) {
      const pathStore = currentPath.match(/^\/(east|south)\/?$/);
      const store = document.body.dataset.store || document.body.dataset.entryVariant || pathStore?.[1];
      if (store === 'east' || store === 'south') {
        anchor.href += '?store=' + store;
        const headerLink = document.querySelector('.site-head .site-book');
        if (headerLink) headerLink.href = anchor.href;
      }
    }
    anchor.dataset.bottomNavItem = item.key;
    anchor.innerHTML = '<span class="observe-bottom-nav__icon">' + icons[item.key] + '</span><span>' + item.label + '</span>';
    if (item.key === activeKey) {
      anchor.setAttribute('aria-current', currentPath === new URL(item.href, rootUrl).pathname ? 'page' : 'location');
    }
    if (!onBooking) bindTracking(anchor, item);
    nav.appendChild(anchor);
  });

  document.body.classList.add('observe-bottom-nav-ready');
  document.body.appendChild(nav);

  // Tab 換焦點時，瀏覽器可能把下個控制項留在固定列後方。
  document.addEventListener('focusin', (event) => {
    const target = event.target;
    if (nav.contains(target) || !target.matches(':focus-visible')) return;
    requestAnimationFrame(() => {
      if (document.activeElement !== target || !nav.offsetHeight) return;
      const overlap = target.getBoundingClientRect().bottom + 10 - nav.getBoundingClientRect().top;
      if (overlap > 0) window.scrollBy({ top: overlap, behavior: 'instant' });
    });
  });
})();
