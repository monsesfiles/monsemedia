/* Ace is the client-only guide. It does not load Studio Ash, call AI, or change client records. */
(() => {
  'use strict';
  const data = {
    en: {
      open:'Open Ace, Monse Media client guide', sub:'CLIENT PORTAL GUIDE', close:'Close Ace', intro:'Hi, I’m Ace, your Monse Media client guide. I can help you find your sessions, payment instructions, galleries, and photo edits. I don’t change bookings or take payments.',
      placeholder:'Ask about your project…', send:'Ask', voice:'Read aloud', stop:'Stop audio', privacy:'Questions stay here unless you choose to send one to Monsé.', forward:'Send this question to Monsé', handoff:'You can review and send this question on the contact page.', clientSpace:'Open Client Space', topics:'Browse 100 answers', topicPlaceholder:'Choose a topic',
      missing:'No on-device British male voice is available. You can keep chatting in text.', failure:'Audio couldn’t play. Try tapping Read aloud again.', spanish:'The British English voice is available in English. This answer is shown in Spanish.',
      fallback:'I can help with booking, payments, galleries, photo edits, or delivery. For something specific to your project, contact Monsé.',
      booking:['My booking','Open your sessions to see the date and time. To ask for a change, use the options on your booking if shown, or contact Monsé. A request isn’t a confirmed change.','View booking'],
      payment:['My payment','Open Projects & payments to see what is due and the payment options provided for your project. Ace can’t take or confirm a payment.','View projects & payments'],
      photos:['My photos','Open a released gallery to browse your photos. Use the favorite or download controls where available. If a gallery hasn’t been released, check project progress or contact Monsé.','View galleries'],
      edit:['Request an edit','In Client Space, open Photo edits or select the specific image in your gallery if the option appears. Describe what you’d like changed before submitting.','View photo edits'],
      contact:['Contact Monsé','For a personal answer, use the contact page to reach Monsé. Don’t share passwords or payment details in chat.','Open contact page'],
      delivery:['Delivery','For photo projects, standard delivery is a downloadable Client Space gallery in the agreed timeframe. Check your project for the delivery terms that apply to you.','View galleries']
    },
    es: {
      open:'Abrir Ace, guía para clientes de Monse Media', sub:'GUÍA DEL PORTAL DE CLIENTES', close:'Cerrar Ace', intro:'Hola, soy Ace, tu guía para clientes de Monse Media. Puedo ayudarte a encontrar tus sesiones, instrucciones de pago, galerías y retoques. No cambio reservas ni cobro pagos.',
      placeholder:'Pregunta sobre tu proyecto…', send:'Preguntar', voice:'Leer en voz alta', stop:'Detener audio', privacy:'Tus preguntas se quedan aquí a menos que decidas enviarlas a Monsé.', forward:'Enviar esta pregunta a Monsé', handoff:'Puedes revisar y enviar esta pregunta en la página de contacto.', clientSpace:'Abrir el portal de clientes', topics:'Ver 100 respuestas', topicPlaceholder:'Elige un tema',
      missing:'No hay una voz británica masculina instalada. Puedes seguir usando el chat por escrito.', failure:'No se pudo reproducir el audio. Vuelve a tocar Leer en voz alta.', spanish:'La voz británica está disponible en inglés. Esta respuesta aparece en español.',
      fallback:'Puedo ayudarte con reservas, pagos, galerías, retoques y entregas. Para algo específico de tu proyecto, contacta a Monsé.',
      booking:['Mi reserva','Abre tus sesiones para ver la fecha y hora. Para solicitar un cambio, usa las opciones de tu reserva si aparecen o contacta a Monsé. La solicitud no confirma el cambio.','Ver mi reserva'],
      payment:['Mi pago','En Proyectos y pagos puedes ver el saldo y las opciones de pago de tu proyecto. Ace no cobra ni confirma pagos.','Ver proyectos y pagos'],
      photos:['Mis fotos','Abre una galería que ya te hayan entregado. Usa las opciones de favoritos y descargas cuando estén disponibles. Si todavía no aparece, revisa tu proyecto o contacta a Monsé.','Ver galerías'],
      edit:['Pedir un retoque','Abre Retoques en el portal o selecciona la foto si la galería ofrece esa opción. Describe el cambio que quieres antes de enviar la solicitud.','Ver retoques'],
      contact:['Contactar a Monsé','Usa la página de contacto para hablar con Monsé. No compartas contraseñas ni datos de pago en el chat.','Abrir contacto'],
      delivery:['Entrega','La entrega estándar de fotos es una galería descargable en el portal dentro del plazo acordado. Consulta tu proyecto para ver los términos de tu entrega.','Ver galerías']
    }
  };
  const workspace = ['dashboardWorkspace','dashboard','svContent','galleryWorkspace','guestActions','settingsWorkspace','bookingWorkspace']
    .map(id => document.getElementById(id)).find(Boolean);
  if (!workspace || typeof window.HTMLDialogElement?.prototype.showModal !== 'function') return;
  const dashboard = workspace.id === 'dashboardWorkspace';
  const service = workspace.id === 'svContent';
  const gallery = workspace.id === 'galleryWorkspace';
  const guestGallery = workspace.id === 'guestActions';
  const settings = workspace.id === 'settingsWorkspace';
  const booking = workspace.id === 'bookingWorkspace';
  const bookingRoute = dashboard ? '#upcoming' : service ? '#svName' : booking ? '#booking-form'
    : gallery || guestGallery || settings ? 'dashboard.html#upcoming' : '#booking-heading';
  const paymentRoute = dashboard ? '#productionClient' : service ? '#svPaymentExperience' : 'dashboard.html#productionClient';
  function targetRoute(key) {
    const collection = document.getElementById('selectedGallery');
    const galleryRoute = dashboard ? '#deliveredGalleries' : guestGallery ? '#guestPhotos'
      : service || settings || booking ? 'dashboard.html#deliveredGalleries' : gallery ? (collection?.hidden === false ? '#selectedGallery' : '#collectionsSection') : '#gallerySection';
    return {
      booking: bookingRoute, payment: paymentRoute,
      photos: galleryRoute, delivery: galleryRoute,
      edit: dashboard ? '#clientEditRequests' : guestGallery && document.getElementById('galleryEditRequests')?.hidden === false
        ? '#galleryEditRequests' : 'dashboard.html#clientEditRequests',
      contact: 'contact.html#contact'
    }[key];
  }
  const known = ['booking','payment','photos','edit','contact','delivery'];
  const patterns = [
    ['edit',/\b(?:edit|editing|retouch|revision|retouching|retoques?|editar|edicion|retocar)\b/],
    ['payment',/\b(?:pay|payments?|due|deposit|balance|invoice|pagar|pago|pagos|deposito|saldo|factura)\b/],
    ['booking',/\b(?:booking|bookings|appointment|session|reschedule|cancel|date|reservas?|cita|sesion|reprogramar|cancelar|fecha)\b/],
    ['delivery',/\b(?:delivery|delivered|turnaround|ready|entrega|listas?|plazo|entregan)\b/],
    ['photos',/\b(?:gallery|galleries|photos?|pictures?|download|favorites?|galerias?|fotos?|descargar|descargas?|favorit[oa]s?)\b/],
    ['contact',/\b(?:contact|monse|email|message|contactar|contacto|correo|mensaje)\b/]
  ];
  const classify = value => {
    const q = value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    if (/\b(?:refund|reembolso|overcharg(?:e|ed)|charged twice|cobro doble|password|contrasena|dispute|disputa|exception|excepcion)\b/.test(q)) return '';
    return patterns.find(([, re]) => re.test(q))?.[0] || '';
  };
  const host = document.createElement('div');
  host.dataset.clientAsh = ''; // Retain the existing client shell selector for compatibility.
  host.dataset.assistant = 'client-ace';
  host.hidden = true;
  // A geometric signature keeps Ace visually separate from the Studio cat.
  const aceMark = '<span class="client-ace-mark" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none" focusable="false"><path d="M16 5 26 25h-5l-5-11-5 11H6L16 5Z" fill="currentColor"/><path d="M12 22h8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="24.5" cy="8" r="1.5" fill="currentColor"/></svg></span>';
  // No user or project content is interpolated into this fixed template.
  host.innerHTML = `<button type="button" class="client-ash-launch" aria-haspopup="dialog" aria-controls="clientAshDialog">${aceMark}<span>Ace</span></button>
    <dialog id="clientAshDialog" aria-labelledby="clientAshTitle" data-no-translate>
      <header class="ash-client-head">${aceMark}<div><h2 id="clientAshTitle">Ace</h2><p data-sub></p></div><button type="button" class="ash-client-close">×</button></header>
      <div class="ash-client-content"><div class="ash-client-log" role="log" aria-live="polite"></div><a class="ash-client-link" hidden></a><a class="ash-client-link" data-forward href="contact.html#contact" hidden></a><div class="ash-client-actions"></div><div data-ash-tools></div><details class="ash-client-topics" data-ash-topics hidden><summary></summary><select></select></details>
      <form><input type="text" maxlength="180" autocomplete="off"><button type="submit"></button></form>
      <div class="ash-client-foot"><button type="button" data-speak></button><button type="button" data-stop hidden></button><span data-voice-status role="status"></span><p data-privacy></p></div></div>
    </dialog>`;
  document.body.append(host);
  const $ = selector => host.querySelector(selector);
  const dock = dashboard ? workspace.querySelector('.noir-sidebar') : null;
  if (dock && typeof ResizeObserver === 'function') {
    new ResizeObserver(() => {
      const height = Math.ceil(dock.getBoundingClientRect().height);
      if (height > 0) host.style.setProperty('--ash-client-dock', height+'px');
    }).observe(dock);
  }
  const launch = $('.client-ash-launch'), close = $('.ash-client-close'), dialog = $('dialog'), form = $('form'), input = $('input');
  const log = $('.ash-client-log'), link = $('.ash-client-link'), forward = $('[data-forward]'), options = $('.ash-client-actions');
  const speaking = $('[data-speak]'), stop = $('[data-stop]'), message = $('[data-voice-status]');
  let utterance = null, latest = '', unresolved = '', destination = null;
  const lang = () => {
    if (service) {
      try { if (localStorage.getItem('monse-media.language') === 'es') return 'es'; } catch {}
    }
    return /^es\b/i.test(document.documentElement.lang) ? 'es' : 'en';
  };
  const strings = () => data[lang()];
  const buttons = known.filter(key => key !== 'delivery').map(key => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.ashTopic = key;
    button.addEventListener('click', () => show(key, strings()[key][0]));
    options.append(button);
    return button;
  });
  function silence() {
    if (utterance) {
      utterance = null;
      window.speechSynthesis?.cancel();
    }
    stop.hidden = true;
  }
  function bubble(text, role) {
    const el = document.createElement('p');
    el.className = 'ash-client-copy ash-client-'+role;
    el.textContent = text;
    log.append(el);
    while (log.children.length > 21) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
  }
  function show(key, question = '', reset = true) {
    silence();
    message.textContent = '';
    const t = strings();
    const detail = t[key];
    latest = Array.isArray(detail) ? detail[1] : detail || t.fallback;
    unresolved = known.includes(key) && question === t[key][0] ? '' : question;
    forward.hidden = !unresolved;
    if (reset && !question) log.replaceChildren();
    if (question) bubble(question, 'user');
    bubble(latest, 'assistant');
    const route = key && targetRoute(key);
    // Never send a guest or invite token in a query, route, or speech request.
    const target = route?.startsWith('#') ? document.getElementById(route.slice(1)) : null;
    const href = target?.closest('[hidden],.hidden') ? (dashboard ? '#dashboardOverview' : 'dashboard.html') : route;
    link.hidden = !href;
    if (href) {
      link.setAttribute('href',href);
      link.textContent = !dashboard && href.startsWith('dashboard.html') ? t.clientSpace : detail[2];
    } else link.removeAttribute('href');
  }
  function resetTools() {
    const tools = $('[data-ash-tools]');
    tools.replaceChildren();
    const getSlots = dashboard ? () => Array.from(
      workspace.querySelectorAll('#upcomingSessions [data-ash-session-start]')
    ).filter(node => !node.closest('[hidden],.hidden')).map(node => ({
      start: node.dataset.ashSessionStart,
      end: node.dataset.ashSessionEnd,
      minutes: node.dataset.ashSessionMinutes
    })) : undefined;
    window.MonseAshClientTools?.mount(tools, lang(), getSlots);
  }
  function showGuidance(topic, question) {
    silence();
    latest = topic.answer[lang()];
    unresolved = question || '';
    link.hidden = true;
    link.removeAttribute('href');
    forward.hidden = !unresolved;
    message.textContent = '';
    bubble(question || topic.title[lang()], 'user');
    bubble(latest, 'assistant');
  }
  const topicPanel = $('[data-ash-topics]'), topicSelect = topicPanel.querySelector('select');
  topicSelect.addEventListener('change', () => {
    const topic = window.MonseAshTopics?.topics.find(item => item.id === topicSelect.value);
    if (topic) { showGuidance(topic); topicPanel.open = false; }
    topicSelect.selectedIndex = 0;
  });
  const localeGroups = {
    en:['Choosing a service','Shoot prep','Location','Weddings & events','Video & social','Design & web','Pricing & privacy','Prints & extras','Account & device','Other tools'],
    es:['Elegir un servicio','Preparación','Ubicación','Bodas y eventos','Video y redes','Diseño y web','Precios y privacidad','Impresiones y extras','Cuenta y dispositivos','Otras herramientas']
  };
  function addOptions() {
    const topics = window.MonseAshTopics?.topics || [];
    topicPanel.hidden = !topics.length;
    topicPanel.querySelector('summary').textContent = strings().topics;
    topicSelect.setAttribute('aria-label', strings().topicPlaceholder);
    const placeholder = new Option(strings().topicPlaceholder,'');
    placeholder.disabled = true;
    topicSelect.replaceChildren(placeholder);
    const groups = new Map();
    for (const topic of topics) {
      if (!groups.has(topic.category)) {
        const group = document.createElement('optgroup');
        group.label = localeGroups[lang()][groups.size] || topic.category;
        topicSelect.append(group);
        groups.set(topic.category,group);
      }
      groups.get(topic.category).append(new Option(topic.title[lang()],topic.id));
    }
  }
  function labels() {
    const t = strings();
    launch.setAttribute('aria-label',t.open);
    close.setAttribute('aria-label',t.close);
    $('[data-sub]').textContent = t.sub;
    $('[data-privacy]').textContent = t.privacy;
    input.placeholder = t.placeholder;
    input.setAttribute('aria-label',t.placeholder);
    form.querySelector('button').textContent = t.send;
    speaking.textContent = t.voice;
    stop.textContent = t.stop;
    forward.textContent = t.forward;
    for (const button of buttons) button.textContent = t[button.dataset.ashTopic][0];
    resetTools();
    addOptions();
    show('intro');
  }
  function sync() {
    host.hidden = workspace.hidden || workspace.classList.contains('hidden');
    if (host.hidden) {
      if (dialog.open) dialog.close();
      input.value = '';
      topicPanel.open = false;
      resetTools();
      show('intro');
    }
  }
  if (dashboard) workspace.addEventListener('monse-dashboard-lock', () => { if (dialog.open) dialog.close(); resetTools(); });
  launch.addEventListener('click', () => { if (!host.hidden && !dialog.open) dialog.showModal(); });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    silence();
    const target = destination;
    destination = null;
    if (host.hidden) return;
    if (!target) { launch.focus(); return; }
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex','-1');
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'start'});
  });
  link.addEventListener('click', event => {
    const href = link.getAttribute('href') || '';
    // Guest invitations and private gallery links may use the URL fragment.
    // Navigate within those pages without replacing credentials or reopening.
    if (!dashboard && href.startsWith('#')) {
      event.preventDefault();
      const target = document.getElementById(href.slice(1));
      if (target && !target.closest('[hidden],.hidden')) destination = target;
    }
    dialog.close();
  });
  forward.addEventListener('click', event => {
    if (!unresolved || host.hidden) { event.preventDefault(); return; }
    try { sessionStorage.setItem('monse-ash-contact-draft', unresolved); } catch {}
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!input.value.trim() || host.hidden) return;
    const question = input.value.trim().slice(0,180);
    const guidance = window.MonseAshTopics?.match(question,lang());
    if (guidance) showGuidance(guidance, question);
    else {
      const topic = classify(question);
      show(topic || 'fallback', question);
      if (!topic) message.textContent = strings().handoff;
    }
    input.value = '';
  });
  speaking.addEventListener('click', () => {
    silence();
    if (lang() === 'es') { message.textContent = strings().spanish; return; }
    const synth = window.speechSynthesis;
    const voice = window.MonseAshVoice?.list(synth)[0];
    if (!voice || typeof window.SpeechSynthesisUtterance !== 'function') { message.textContent = strings().missing; return; }
    const line = new SpeechSynthesisUtterance(latest);
    line.lang = 'en-GB'; line.voice = voice; line.rate = .93;
    line.onend = () => { if (utterance === line) { utterance = null; stop.hidden = true; } };
    line.onerror = () => { if (utterance === line) { utterance = null; stop.hidden = true; message.textContent = strings().failure; } };
    try { utterance = line; stop.hidden = false; message.textContent = ''; synth.speak(line); }
    catch { silence(); message.textContent = strings().failure; }
  });
  stop.addEventListener('click',silence);
  document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); });
  window.addEventListener('monse-language-change',labels);
  new MutationObserver(sync).observe(workspace,{attributes:true,attributeFilter:['hidden','class']});
  labels(); sync();
})();
