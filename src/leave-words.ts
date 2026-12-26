// The leave planner in other languages (src/leave-abroad.ts), and the words on its picture (src/leave-image.ts).
// "also" is the holidays a region has on top of the nationwide ones, as in the addresses of /time-off. Only type imports: tests run it as it is.
import type { Style } from "./holidays";

export type PictureWords = {
  months: string[]; letters: string; place: string; address: string; make: string; book: string; holiday: string; off: string;
  title: (leave: number, off: number) => string; range: (a: string, b: string) => string; list: (dates: string[]) => string;
  daysOff: (n: number) => string; ask: (dates: string) => string; askDays: (n: number) => string; rest: (more: number, free: number) => string;
};
export type Language = PictureWords & {
  lang: string; tool: string; path: string; shorts: string[]; country: string; days: number; regions: { slug: string; name: string; also: string }[]; names: Record<string, string>;
  span: (a: string, b: string) => string; long: (d: string) => string;
  t: {
    title: string; description: string; h1: string; lede: string; sum: (booked: number, breaks: number, free: number) => string; none: string; row: (off: number, leave: number, dates: string) => string; freeRow: (off: number) => string;
    free: string; picture: string; share: string; save: string; send: string; sendText: (leave: number, off: number, url: string) => string; more: string; copy: string; copied: string; copyThis: string;
    change: string; howMany: string; where: string; like: string; likes: Record<Style, string>; button: string; wrong: (max: number) => string; table: string; tableHead: [string, string, string]; dayCount: (n: number) => string; spare: (n: number) => string;
    holidays: string; about: string; source: [string, string]; private: string; english: string; calendar: string; policy: string;
  };
};

const at = (d: string) => new Date(d), day = (d: string) => Number(d.slice(8)), month = (d: string) => Number(d.slice(5, 7)) - 1, sameMonth = (a: string, b: string) => a.slice(0, 7) === b.slice(0, 7);
// Dates in a row become one stretch.
function runs(dates: string[]): [string, string][] {
  const out: [string, string][] = [];
  for (const d of dates) { const run = out.at(-1); if (run && Date.parse(d) - Date.parse(run[1]) === 864e5) run[1] = d; else out.push([d, d]); }
  return out;
}
const join = (l: string[], and: string) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} ${and} ${l.at(-1)}`);
const N = "\u00a0"; // French puts a space before : ? ! that must not break the line

const FR_MONTHS = ["janvier", "f\u00e9vrier", "mars", "avril", "mai", "juin", "juillet", "ao\u00fbt", "septembre", "octobre", "novembre", "d\u00e9cembre"], FR_DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const frDay = (d: string) => (day(d) === 1 ? "1er" : String(day(d))), frDate = (d: string) => `${frDay(d)} ${FR_MONTHS[month(d)]}`;
const frRange = (a: string, b: string) => (a === b ? frDate(a) : `${sameMonth(a, b) ? frDay(a) : frDate(a)} au ${frDate(b)}`);
const frDays = (n: number) => (n > 1 ? `${n} jours` : `${n} jour`), frTitle = (leave: number, off: number) => `${frDays(leave)} pos\u00e9${leave > 1 ? "s" : ""}, ${off} jours de repos`;
const frList = (dates: string[]) => join(runs(dates).map(([a, b]) => (a === b ? `le ${frDate(a)}` : `du ${frRange(a, b)}`)), "et");

const DE_MONTHS = ["Januar", "Februar", "M\u00e4rz", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"], DE_DAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const deDate = (d: string) => `${day(d)}. ${DE_MONTHS[month(d)]}`, deRange = (a: string, b: string) => (a === b ? deDate(a) : `${sameMonth(a, b) ? `${day(a)}.` : deDate(a)} bis ${deDate(b)}`);
const deLeave = (n: number) => (n === 1 ? "1 Urlaubstag" : `${n} Urlaubstage`), deDays = (n: number) => (n === 1 ? "1 Tag" : `${n} Tage`), deTitle = (leave: number, off: number) => `${deLeave(leave)}, ${off} Tage frei`;
const deList = (dates: string[]) => join(runs(dates).map(([a, b]) => deRange(a, b)), "und");

const TR_MONTHS = ["Ocak", "\u015eubat", "Mart", "Nisan", "May\u0131s", "Haziran", "Temmuz", "A\u011fustos", "Eyl\u00fcl", "Ekim", "Kas\u0131m", "Aral\u0131k"], TR_DAYS = ["Pazar", "Pazartesi", "Sal\u0131", "\u00c7ar\u015famba", "Per\u015fembe", "Cuma", "Cumartesi"];
const trDate = (d: string) => `${day(d)} ${TR_MONTHS[month(d)]}`, trLong = (d: string) => `${trDate(d)} ${TR_DAYS[at(d).getUTCDay()]}`, trRange = (a: string, b: string) => (a === b ? trDate(a) : `${sameMonth(a, b) ? day(a) : trDate(a)} - ${trDate(b)}`);
const trDays = (n: number) => `${n} g\u00fcn`, trTitle = (leave: number, off: number) => `${leave} g\u00fcn izin, ${off} g\u00fcn tatil`, trList = (dates: string[]) => join(runs(dates).map(([a, b]) => trRange(a, b)), "ve");

export const LANGUAGES: Language[] = [
  {
    lang: "fr", tool: "conges", path: "/conges-2027", shorts: ["/conges", "/ponts-2027"], country: "france", days: 25,
    regions: [{ slug: "", name: "France, hors Alsace-Moselle", also: "" }, { slug: "alsace-moselle", name: "Alsace-Moselle", also: "0326" }],
    names: { "0101": "Jour de l'An", "0326": "Vendredi saint", "0329": "Lundi de P\u00e2ques", "0501": "F\u00eate du Travail", "0506": "Ascension", "0508": "Victoire de 1945", "0517": "Lundi de Pentec\u00f4te", "0714": "F\u00eate nationale", "0815": "Assomption", "1101": "Toussaint", "1111": "Armistice de 1918", "1225": "No\u00ebl" },
    months: FR_MONTHS.map((m) => m[0].toUpperCase() + m.slice(1)), letters: "LMMJVSD", place: "France, 2027", address: "swish.vibe-research.net/conges", make: "Vos dates : swish.vibe-research.net/conges",
    book: "\u00c0 poser", holiday: "Jour f\u00e9ri\u00e9", off: "Repos aussi",
    title: frTitle, range: frRange, list: frList, daysOff: frDays, ask: (d) => `Posez ${d}`, askDays: (n) => `Posez ${frDays(n)}`,
    rest: (more, free) => `Et ${[more ? `${more} de plus` : "", free ? (free === 1 ? "un long week-end sans rien poser" : `${free} longs week-ends sans rien poser`) : ""].filter(Boolean).join(", et ")}`,
    span: (a, b) => `Du ${FR_DAYS[at(a).getUTCDay()]} ${sameMonth(a, b) ? frDay(a) : frDate(a)} au ${FR_DAYS[at(b).getUTCDay()]} ${frDate(b)}`, long: (d) => `${FR_DAYS[at(d).getUTCDay()]} ${frDate(d)}`,
    t: {
      title: `Cong\u00e9s 2027${N}: quels jours poser pour profiter des ponts`, description: "Indiquez vos jours de cong\u00e9s et voyez les ponts de 2027 \u00e0 poser, avec les dates exactes. Une image \u00e0 garder ou \u00e0 partager. Gratuit, sans compte.",
      h1: `Cong\u00e9s 2027${N}: quels jours poser${N}?`, lede: "Indiquez combien de jours vous avez. On cherche les dates qui vous donnent le plus de repos autour des jours f\u00e9ri\u00e9s.",
      sum: (booked, breaks, free) => `Week-ends et jours f\u00e9ri\u00e9s compris. ${free ? `${booked} jours en ${breaks} p\u00e9riode${breaks > 1 ? "s" : ""} \u00e0 poser, le reste en ${free === 1 ? "un long week-end" : `${free} longs week-ends`} sans rien poser.` : `Le tout en ${breaks} p\u00e9riode${breaks > 1 ? "s" : ""}.`}`,
      none: "Il ne reste plus de pont \u00e0 prendre en 2027.", row: (off, leave, dates) => `${off} jours de repos pour ${frDays(leave)} \u00e0 poser${N}: ${dates}.`, freeRow: (off) => `${off} jours, rien \u00e0 poser.`, free: "Les longs week-ends sans rien poser",
      picture: "Votre ann\u00e9e en image", share: "Partager l'image", save: "Enregistrer l'image", send: "Envoyez vos dates", sendText: (leave, off, url) => `Mes cong\u00e9s 2027${N}: ${frTitle(leave, off)}. Et vous${N}? ${url}`, more: "Partager\u2026", copy: "Copier", copied: "Copi\u00e9", copyThis: "Copiez ce texte :",
      change: "Changer mes jours", howMany: `Combien de jours pouvez-vous poser en 2027${N}?`, where: `O\u00f9 travaillez-vous${N}?`, like: `Vous pr\u00e9f\u00e9rez${N}?`, likes: { best: "Le plus de repos", weekends: "Des longs week-ends", weeks: "Des semaines enti\u00e8res" }, button: "Voir mes dates", wrong: (max) => `Indiquez entre 1 et ${max} jours.`,
      table: `Et avec plus ou moins de jours${N}?`, tableHead: ["Vous avez", "Vous posez", "Vous vous reposez"], dayCount: frDays, spare: (n) => `Il vous reste ${frDays(n)} \u00e0 poser quand vous voulez.`,
      holidays: "Les jours f\u00e9ri\u00e9s de 2027 qui tombent en semaine", about: "On compte en jours ouvr\u00e9s, du lundi au vendredi. Certaines entreprises travaillent le lundi de Pentec\u00f4te (journ\u00e9e de solidarit\u00e9). Demandez \u00e0 votre employeur avant de r\u00e9server.", source: ["Dates : calendrier officiel du gouvernement", "https://calendrier.api.gouv.fr/jours-feries/metropole/2027.json"],
      private: "Sans compte. Vos r\u00e9ponses ne sont pas enregistr\u00e9es, elles sont seulement dans le lien.", english: "Cette page en anglais", calendar: "Calendrier 2027 \u00e0 imprimer (en anglais)", policy: "Confidentialit\u00e9 (en anglais)",
    },
  },
  {
    lang: "de", tool: "brueckentage", path: "/brueckentage-2027", shorts: ["/urlaub", "/brueckentage"], country: "germany", days: 20,
    // The days a state has on top of the nine nationwide ones, where they fall on a working day in 2027: https://www.adac.de/news/reise-feiertage-brueckentage-2027/
    regions: [["", "Nur bundesweite Feiertage", ""], ["baden-wuerttemberg", "Baden-W\u00fcrttemberg", "0106.0527.1101"], ["bayern", "Bayern", "0106.0527.1101"], ["berlin", "Berlin", "0308"], ["brandenburg", "Brandenburg", ""], ["bremen", "Bremen", ""], ["hamburg", "Hamburg", ""], ["hessen", "Hessen", "0527"], ["mecklenburg-vorpommern", "Mecklenburg-Vorpommern", "0308"], ["niedersachsen", "Niedersachsen", ""], ["nordrhein-westfalen", "Nordrhein-Westfalen", "0527.1101"], ["rheinland-pfalz", "Rheinland-Pfalz", "0527.1101"], ["saarland", "Saarland", "0527.1101"], ["sachsen", "Sachsen", "1117"], ["sachsen-anhalt", "Sachsen-Anhalt", "0106"], ["schleswig-holstein", "Schleswig-Holstein", ""], ["thueringen", "Th\u00fcringen", "0920"]].map(([slug, name, also]) => ({ slug, name, also })),
    names: { "0101": "Neujahr", "0106": "Heilige Drei K\u00f6nige", "0308": "Internationaler Frauentag", "0326": "Karfreitag", "0329": "Ostermontag", "0501": "Tag der Arbeit", "0506": "Christi Himmelfahrt", "0517": "Pfingstmontag", "0527": "Fronleichnam", "0920": "Weltkindertag", "1003": "Tag der Deutschen Einheit", "1101": "Allerheiligen", "1117": "Bu\u00df- und Bettag", "1225": "1. Weihnachtsfeiertag", "1226": "2. Weihnachtsfeiertag" },
    months: DE_MONTHS, letters: "MDMDFSS", place: "Deutschland, 2027", address: "swish.vibe-research.net/urlaub", make: "Deine Tage: swish.vibe-research.net/urlaub",
    book: "Urlaub nehmen", holiday: "Feiertag", off: "Auch frei",
    title: deTitle, range: deRange, list: deList, daysOff: deDays, ask: (d) => `Urlaub: ${d}`, askDays: deLeave,
    rest: (more, free) => `Und ${[more ? `${more} weitere` : "", free ? (free === 1 ? "ein langes Wochenende ohne Urlaub" : `${free} lange Wochenenden ohne Urlaub`) : ""].filter(Boolean).join(", und ")}`,
    span: (a, b) => `${DE_DAYS[at(a).getUTCDay()]}, ${sameMonth(a, b) ? `${day(a)}.` : deDate(a)} bis ${DE_DAYS[at(b).getUTCDay()]}, ${deDate(b)}`, long: (d) => `${DE_DAYS[at(d).getUTCDay()]}, ${deDate(d)}`,
    t: {
      title: "Br\u00fcckentage 2027: Wann sich Urlaub lohnt, f\u00fcr jedes Bundesland", description: "Gib deine Urlaubstage und dein Bundesland an und sieh, wann du 2027 am meisten frei bekommst, mit genauen Daten. Als Bild zum Speichern und Teilen. Kostenlos, ohne Konto.",
      h1: "Br\u00fcckentage 2027: Wann lohnt sich Urlaub?", lede: "Sag uns, wie viele Urlaubstage du hast und wo du arbeitest. Wir suchen die Tage, die dir rund um die Feiertage am meisten bringen.",
      sum: (booked, breaks, free) => `Wochenenden und Feiertage mitgez\u00e4hlt. ${free ? `${booked} Tage in ${breaks === 1 ? "einer Auszeit" : `${breaks} Auszeiten`} mit Urlaub, der Rest in ${free === 1 ? "einem langen Wochenende" : `${free} langen Wochenenden`} ohne Urlaub.` : `Alles in ${breaks === 1 ? "einer Auszeit" : `${breaks} Auszeiten`}.`}`,
      none: "2027 gibt es keine Br\u00fcckentage mehr.", row: (off, leave, dates) => `${off} Tage frei f\u00fcr ${deLeave(leave)}: ${dates}.`, freeRow: (off) => `${off} Tage, ganz ohne Urlaub.`, free: "Lange Wochenenden ohne Urlaub",
      picture: "Dein Jahr als Bild", share: "Bild teilen", save: "Bild speichern", send: "Schick deine Tage weiter", sendText: (leave, off, url) => `Mein Urlaub 2027: ${deTitle(leave, off)}. Und du? ${url}`, more: "Teilen\u2026", copy: "Kopieren", copied: "Kopiert", copyThis: "Diesen Text kopieren:",
      change: "Etwas \u00e4ndern", howMany: "Wie viele Urlaubstage hast du 2027?", where: "In welchem Bundesland arbeitest du?", like: "Was ist dir lieber?", likes: { best: "M\u00f6glichst viel frei", weekends: "Lange Wochenenden", weeks: "Ganze Wochen" }, button: "Meine Tage zeigen", wrong: (max) => `Gib 1 bis ${max} Tage an.`,
      table: "Und mit mehr oder weniger Urlaub?", tableHead: ["Du hast", "Du nimmst", "Du hast frei"], dayCount: deDays, spare: (n) => `${n === 1 ? "Ein Urlaubstag bleibt" : `${n} Urlaubstage bleiben`} dir f\u00fcr den Rest des Jahres.`,
      holidays: "Feiertage 2027, die auf einen Werktag fallen", about: "Wir rechnen mit einer Woche von Montag bis Freitag. Feiertage, die nur in einzelnen Gemeinden gelten, fehlen hier. Frag deinen Arbeitgeber, bevor du buchst.", source: ["Daten vom ADAC", "https://www.adac.de/news/reise-feiertage-brueckentage-2027/"],
      private: "Ohne Konto. Deine Angaben speichern wir nicht, sie stehen nur im Link.", english: "Diese Seite auf Englisch", calendar: "Kalender 2027 zum Ausdrucken (auf Englisch)", policy: "Datenschutz (auf Englisch)",
    },
  },
  {
    lang: "tr", tool: "izin", path: "/izin-2027", shorts: ["/izin"], country: "turkey", days: 14, regions: [{ slug: "", name: "T\u00fcrkiye", also: "" }],
    names: { "0101": "Y\u0131lba\u015f\u0131", "0309": "Ramazan Bayram\u0131", "0310": "Ramazan Bayram\u0131 2. g\u00fcn", "0311": "Ramazan Bayram\u0131 3. g\u00fcn", "0423": "Ulusal Egemenlik ve \u00c7ocuk Bayram\u0131", "0501": "Emek ve Dayan\u0131\u015fma G\u00fcn\u00fc", "0516": "Kurban Bayram\u0131", "0517": "Kurban Bayram\u0131 2. g\u00fcn", "0518": "Kurban Bayram\u0131 3. g\u00fcn", "0519": "Kurban Bayram\u0131 4. g\u00fcn ve 19 May\u0131s Gen\u00e7lik ve Spor Bayram\u0131", "0715": "Demokrasi ve Mill\u00ee Birlik G\u00fcn\u00fc", "0830": "Zafer Bayram\u0131", "1029": "Cumhuriyet Bayram\u0131" },
    months: TR_MONTHS, letters: "PS\u00c7PCCP", place: "T\u00fcrkiye, 2027", address: "swish.vibe-research.net/izin", make: "Sizin g\u00fcnleriniz: swish.vibe-research.net/izin",
    book: "\u0130zin al\u0131n", holiday: "Resmi tatil", off: "Tatil",
    title: trTitle, range: trRange, list: trList, daysOff: trDays, ask: (d) => `\u0130zin: ${d}`, askDays: (n) => `${n} g\u00fcn izin`,
    rest: (more, free) => `Ayr\u0131ca ${[more ? `${more} tatil daha` : "", free ? `izin gerektirmeyen ${free} uzun tatil` : ""].filter(Boolean).join(" ve ")}`,
    span: (a, b) => `${trLong(a)} - ${trLong(b)}`, long: trLong,
    t: {
      title: "2027 izin plan\u0131: hangi g\u00fcnlerde izin almal\u0131", description: "Ka\u00e7 g\u00fcn izniniz oldu\u011funu yaz\u0131n, 2027 resmi tatillerini en uzun tatile \u00e7eviren g\u00fcnleri g\u00f6r\u00fcn. Kesin tarihler ve kaydedip payla\u015fabilece\u011finiz bir g\u00f6rsel. \u00dccretsiz, hesap gerekmez.",
      h1: "2027'de hangi g\u00fcnlerde izin almal\u0131?", lede: "Ka\u00e7 g\u00fcn izniniz oldu\u011funu yaz\u0131n. Resmi tatillerin etraf\u0131nda size en \u00e7ok tatil kazand\u0131ran g\u00fcnleri bulal\u0131m.",
      sum: (booked, breaks, free) => `Hafta sonlar\u0131 ve resmi tatiller dahil. ${free ? `${booked} g\u00fcn\u00fc izin ald\u0131\u011f\u0131n\u0131z ${breaks} tatilde, kalan\u0131 izin gerektirmeyen ${free} uzun tatilde.` : `Hepsi ${breaks} tatilde.`}`,
      none: "2027'de izinle uzat\u0131lacak resmi tatil kalmad\u0131.", row: (off, leave, dates) => `${leave} g\u00fcn izinle ${off} g\u00fcn tatil: ${dates}.`, freeRow: (off) => `${off} g\u00fcn tatil, izin gerekmez.`, free: "\u0130zin gerektirmeyen uzun tatiller",
      picture: "Y\u0131l\u0131n\u0131z tek g\u00f6rselde", share: "G\u00f6rseli payla\u015f", save: "G\u00f6rseli kaydet", send: "Tarihlerinizi g\u00f6nderin", sendText: (leave, off, url) => `2027 izin plan\u0131m: ${trTitle(leave, off)}. Sizinki? ${url}`, more: "Payla\u015f\u2026", copy: "Kopyala", copied: "Kopyaland\u0131", copyThis: "Bu metni kopyalay\u0131n:",
      change: "G\u00fcnleri de\u011fi\u015ftir", howMany: "2027'de ka\u00e7 g\u00fcn izin kullanabilirsiniz?", where: "Nerede \u00e7al\u0131\u015f\u0131yorsunuz?", like: "Hangisini tercih edersiniz?", likes: { best: "En \u00e7ok tatil", weekends: "Uzun hafta sonlar\u0131", weeks: "Tam haftalar" }, button: "Tarihlerimi g\u00f6ster", wrong: (max) => `1 ile ${max} aras\u0131nda bir say\u0131 yaz\u0131n.`,
      table: "\u0130zniniz daha az ya da daha \u00e7oksa?", tableHead: ["\u0130zniniz", "Kulland\u0131\u011f\u0131n\u0131z", "Tatil"], dayCount: trDays, spare: (n) => `${n} g\u00fcn izniniz diledi\u011finiz zamana kal\u0131r.`,
      holidays: "2027'de hafta i\u00e7ine denk gelen resmi tatiller", about: "Cumartesi ve pazar \u00e7al\u0131\u015fmad\u0131\u011f\u0131n\u0131z\u0131 varsay\u0131yoruz. Baz\u0131 i\u015fyerleri cumartesiyi de izinden sayar. 8 Mart ve 28 Ekim \u00f6\u011fleden sonra da tatildir, o g\u00fcnler i\u00e7in yar\u0131m g\u00fcn izin yetebilir. Yer ay\u0131rtmadan \u00f6nce i\u015fvereninize sorun.", source: ["Tarihler: Diyanet \u0130\u015fleri Ba\u015fkanl\u0131\u011f\u0131", "https://vakithesaplama.diyanet.gov.tr/icerik.php?icerik=159"],
      private: "Hesap gerekmez. Yazd\u0131klar\u0131n\u0131z kaydedilmez, yaln\u0131zca ba\u011flant\u0131da durur.", english: "Bu sayfan\u0131n \u0130ngilizcesi", calendar: "Yazd\u0131r\u0131labilir 2027 takvimi (\u0130ngilizce)", policy: "Gizlilik (\u0130ngilizce)",
    },
  },
];
