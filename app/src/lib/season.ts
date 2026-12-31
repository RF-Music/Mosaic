/* ---------- seasons, rather than months ----------
   Which season a date falls in goes by where whoever's looking is: their time zone says which half of the world that is (nothing is asked
   for), so December is winter in London and summer in Sydney. It's worked out from the date that's already there, so there's nothing to
   wait for. (The website does the same) */
const SOUTH =
  /^(Australia|Antarctica)\/|^America\/(Argentina\/.*|Buenos_Aires|Catamarca|Cordoba|Jujuy|Mendoza|Rosario|Sao_Paulo|Bahia|Fortaleza|Recife|Maceio|Araguaina|Belem|Santarem|Manaus|Porto_Velho|Porto_Acre|Rio_Branco|Eirunepe|Campo_Grande|Cuiaba|Noronha|Asuncion|Montevideo|Santiago|Punta_Arenas|Coyhaique|La_Paz|Lima|Guayaquil)$|^Brazil\/|^Chile\/|^NZ|^Africa\/(Johannesburg|Maseru|Mbabane|Windhoek|Gaborone|Harare|Lusaka|Maputo|Blantyre|Lubumbashi|Kinshasa|Brazzaville|Luanda|Bujumbura|Kigali|Dar_es_Salaam|Nairobi)$|^Indian\/(Antananarivo|Mauritius|Reunion|Mayotte|Comoro|Mahe|Chagos|Christmas|Cocos|Kerguelen)$|^Asia\/(Jakarta|Makassar|Ujung_Pandang|Jayapura|Dili)$|^Atlantic\/(Stanley|South_Georgia|St_Helena)$|^Pacific\/(Auckland|Chatham|Fiji|Tongatapu|Apia|Pago_Pago|Samoa|Noumea|Port_Moresby|Bougainville|Guadalcanal|Efate|Norfolk|Tahiti|Marquesas|Gambier|Pitcairn|Easter|Rarotonga|Niue|Funafuti|Wallis|Fakaofo|Nauru|Kanton|Enderbury)$/;
const NAMES = ['Winter', 'Spring', 'Summer', 'Autumn'];
let south: boolean | null = null;
function southern() {
  if (south == null) {
    let z = '';
    try {
      z = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {}
    // (a phone that won't say: where the clocks go forward for January, it's summer then)
    const y = new Date().getFullYear();
    south = z ? SOUTH.test(z) : new Date(y, 0, 1).getTimezoneOffset() < new Date(y, 6, 1).getTimezoneOffset();
  }
  return south;
}
// a day (2026-12-31), or a moment, as its season and year: Winter 2026, or for a small label Win 26. '' if it isn't one
export function season(d: string | Date | null | undefined, short = false) {
  const s = d instanceof Date ? (isNaN(+d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`) : String(d ?? '');
  const m = /^(\d{4})-(\d{2})/.exec(s);
  if (!m || +m[2] < 1 || +m[2] > 12) return '';
  const n = NAMES[(Math.floor((+m[2] % 12) / 3) + (southern() ? 2 : 0)) % 4];
  return short ? n.slice(0, 3) + ' ' + m[1].slice(2) : n + ' ' + m[1];
}
