/* Client navigation presentation. Existing workspace guards and private routes stay authoritative. */
(() => {
  const routes = {
    home: ['Home', 'Inicio', 'M3 10l9-7 9 7v10h-6v-6H9v6H3z'],
    projects: ['Projects', 'Proyectos', 'M3 7h7l2 2h9v11H3z M3 7V4h7l2 3h9v2'],
    galleries: ['Galleries', 'Galerías', 'M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6 M16 8h.01'],
    help: ['Help', 'Ayuda', 'M4 5h16v12H9l-5 4z M8 9h8 M8 13h5']
  };
  function start() {
    const nav = document.querySelector('[data-client-portal-nav]');
    if (!nav) return;
    const mode = nav.dataset.clientPortalNav;
    if (mode === 'project' &&
        (!new URLSearchParams(location.search).get('project') ||
          new URLSearchParams(location.hash.slice(1)).get('token'))) return;
    const dash = mode === 'dashboard';
    const t = (en, es) => document.documentElement.lang.startsWith('es') ? es : en;
    const prefix = dash ? '' : 'dashboard.html';
    const linkText = (a, en, es) => a.dataset.portalLabel = JSON.stringify([en, es]);
    const makeLink = (url, en, es) => {
      const a = document.createElement('a');
      a.href = url;
      linkText(a, en, es);
      return a;
    };
    const urls = {home: dash ? '#dashboardOverview' : 'dashboard.html',
      projects: prefix + '#upcoming', galleries: 'client-gallery.html', help: prefix + '#clientMessages'};
    const tabs = document.createElement('div');
    tabs.className = 'portal-tabs';
    const links = Object.fromEntries(Object.entries(routes).map(([key, [en, es, path]]) => {
      const a = makeLink(urls[key], en, es);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('focusable', 'false');
      const icon = document.createElementNS(svg.namespaceURI, 'path');
      icon.setAttribute('d', path);
      svg.append(icon);
      a.append(svg, document.createElement('span'));
      tabs.append(a);
      return [key, a];
    }));
    nav.setAttribute('data-no-translate', '');
    nav.replaceChildren(tabs);

    const extras = (parent, items) => {
      if (!parent) return;
      const row = document.createElement('div');
      row.className = 'portal-related';
      row.setAttribute('data-no-translate', '');
      row.append(...items);
      parent.append(row);
    };
    if (dash) {
      const help = document.getElementById('clientMessages');
      const projects = document.getElementById('upcomingHeading');
      const askAce = document.createElement('button');
      askAce.type = 'button';
      askAce.setAttribute('aria-haspopup', 'dialog');
      linkText(askAce, 'Ask Ace', 'Pregunta a Ace');
      askAce.addEventListener('click', () => {
        const host = document.querySelector('[data-assistant="client-ace"]');
        if (host && !host.hidden) host.querySelector('.client-ash-launch')?.click();
      });
      extras(help, [askAce, makeLink('client-settings.html', 'Account settings', 'Configuración de la cuenta')]);
      const wrap = document.createElement('div');
      projects?.insertAdjacentElement('afterend', wrap);
      extras(projects && wrap, [makeLink('#agreements', 'Contracts', 'Contratos'),
        makeLink('#productionClient', 'Payments & receipts', 'Pagos y recibos'),
        makeLink('booking.html', 'New booking', 'Nueva reserva')]);
    } else {
      if (mode === 'galleries') extras(nav, [
        makeLink('dashboard.html#deliveredGalleries', 'Delivered galleries', 'Galerías entregadas')]);
      if (mode === 'project') extras(nav, [
        makeLink('#contractSection', 'Contract', 'Contrato'),
        makeLink('dashboard.html#productionClient', 'Payments & receipts', 'Pagos y recibos')]);
    }
    const dashboardTabs = {
      '#upcoming': 'projects', '#requests': 'projects', '#agreements': 'projects',
      '#productionClient': 'projects', '#deliveredGalleries': 'galleries', '#history': 'galleries',
      '#clientMessages': 'help', '#clientEditRequests': 'help', '#notifications': 'help',
      '#clientNotificationInbox': 'help'
    };
    function update() {
      nav.setAttribute('aria-label', t('Client Space', 'Espacio del cliente'));
      document.querySelectorAll('[data-portal-label]').forEach(el => {
        const [en, es] = JSON.parse(el.dataset.portalLabel);
        (el.querySelector('span') || el).textContent = t(en, es);
        if (el.parentElement?.classList.contains('portal-tabs')) el.setAttribute('aria-label', t(en, es));
      });
      const current = dash ? ((Object.hasOwn(dashboardTabs, location.hash) && dashboardTabs[location.hash]) || 'home')
        : mode === 'galleries' ? 'galleries' : mode === 'settings' ? 'help' : 'projects';
      Object.entries(links).forEach(([key, a]) => {
        if (key === current) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      });
    }
    update();
    if (dash) window.addEventListener('hashchange', update);
    new MutationObserver(update).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})();
