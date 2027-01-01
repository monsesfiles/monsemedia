(() => {
  "use strict";
  const clauses = Object.freeze({
    en: "AI editing: The client may not use AI tools to alter, retouch, or generate new versions of photos delivered by Monse Media, or have anyone else do so, without prior written permission from Monse Media.",
    es: "Edición con IA: El cliente no puede usar herramientas de inteligencia artificial para alterar, retocar ni generar nuevas versiones de las fotos entregadas por Monse Media, ni encargarle a otra persona que lo haga, sin autorización previa y por escrito de Monse Media."
  });
  window.MonsePhotoUsage = Object.freeze({
    clause: language => language === "es" ? clauses.es : clauses.en,
    appliesTo: service => /^(photography|fotograf[ií]a)$/iu.test(String(service || "").trim())
  });
})();
