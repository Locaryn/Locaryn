/**
 * Préparer une page écrite par le modèle pour un cadre isolé.
 *
 * Le cadre n'a pas `allow-same-origin` : la page ne doit jamais toucher
 * l'origine de l'application. Mais une origine opaque fait lever
 * `localStorage` à la première lecture, et la plupart des petites applications
 * web générées (listes, jeux, suivis) s'arrêtent là, page blanche. Une mémoire
 * de remplacement, vidée à chaque rechargement, les laisse tourner.
 */

const MEMOIRE_DE_REMPLACEMENT = `<script>(function(){function memoire(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}["localStorage","sessionStorage"].forEach(function(n){try{window[n].getItem("")}catch(e){Object.defineProperty(window,n,{value:memoire(),configurable:true})}})})();</script>`;

/** Le clic droit d'un aperçu reste à la page : sans cela, le menu du
 *  navigateur (« Actualiser », « Inspecter »…) s'ouvrait dans l'application.
 *  Les gestionnaires de la page passent avant, son propre menu fonctionne. */
const SANS_MENU_NATIF =
  '<script>window.addEventListener("contextmenu",function(e){e.preventDefault()})</script>';

/** Le document à donner à `srcDoc`. Les scripts vont après `<head>` (ou
 *  `<html>`) : placés avant un `<!doctype>`, ils feraient passer la page en
 *  mode de compatibilité. */
export function documentApercu(html: string): string {
  const entete = MEMOIRE_DE_REMPLACEMENT + SANS_MENU_NATIF;
  const m = /<head[^>]*>|<html[^>]*>/i.exec(html);
  if (m) {
    const fin = m.index + m[0].length;
    return html.slice(0, fin) + entete + html.slice(fin);
  }
  return /^\s*<!doctype/i.test(html) ? html.replace(/>/, `>${entete}`) : entete + html;
}
