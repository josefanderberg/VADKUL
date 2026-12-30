/**
 * Adresserna från före #492 låg alla på /skylt med parametrar: köpet (?id=),
 * huset (?hus=1), Min skylt (?hantera=1) och Stripes retur (?skylt_session=).
 * Skriptet står först i /skylt och byter sida innan något ritas.
 */
export const GAMLA_ADRESSER = `(function(l){var p=new URLSearchParams(l.search),v=p.get('hantera')==='1'?'min':p.get('hus')==='1'?'hus':p.has('id')||p.has('skylt_session')?'kop':'';if(v)l.replace('/skylt/'+v+l.search+l.hash)})(window.location)`;
