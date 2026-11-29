/**
 * Tokeniser shared by indexing and querying. Handles English, Devanagari and Hinglish:
 * - a synonym map so "kimat kitni hai", "कीमत" and "price" all hit the same FAQ entry;
 * - Devanagari is transliterated to Roman and every word also gets a phonetic key ("~kimat"), so a Hinglish
 *   question ("kiraya kitna hai") finds a Hindi document ("किराया …") and the other way round, and spelling
 *   variants ("keemat" / "kimat", "makaan" / "makan") meet.
 */

const STOP = new Set(
  (
    "a an the is are was were be been of to in on for and or with by at from as it this that these those what which who how do does did can could " +
    "will would should i me my we our you your they them their there here about into than then so if not no yes please tell want need " +
    "explain describe define meaning mean know people someone something anything give let us also just really much many very " +
    "kya hai hain ka ki ke ko se me mein mai main par pe aur ya bhi hota hoti hote mera mere meri mujhe aap apna apne hum ham kaise kaun " +
    "kitna kitne kitni chahiye karna karni karta karte karu kare batao bataiye ji haan nahi na tha thi wala wali wale liye sakte sakta " +
    "milega milegi milenge hoga hogi rahega raha rahi abhi bas toh to hi kuch thoda karein kariye karo sakta sakti " +
    "है हैं का की के को से में मैं पर और या भी होता होती मेरा मेरे मेरी मुझे आप हम कैसे कौन कितना कितने कितनी चाहिए करना क्या " +
    "मिलेगा मिलेगी मिलेंगे होगा होगी करें करे करिए बताइए बताओ जी हाँ नहीं"
  ).split(/\s+/),
);

/** Everyday synonyms (English, Hinglish, Hindi) → one canonical term, applied to questions and documents alike. */
const SYNONYMS: Record<string, string[]> = {
  kimat: ["price", "cost"], keemat: ["price", "cost"], कीमत: ["price", "cost"], daam: ["price", "cost"], rate: ["price"], charges: ["price", "cost"], fee: ["price", "cost"], fees: ["price", "cost"], pricing: ["price"],
  guarantee: ["warranty"], वारंटी: ["warranty"], गारंटी: ["warranty"],
  refund: ["refund", "return"], money: ["money", "refund"], reimburse: ["refund"], wapas: ["refund", "return"], वापस: ["refund", "return"], cancel: ["cancel", "cancellation"], cancellation: ["cancel"],
  appointment: ["appointment", "booking", "meeting"], booking: ["appointment", "booking"], meeting: ["appointment", "meeting"], slot: ["appointment", "time"], demo: ["demo", "appointment"],
  timing: ["hours", "time"], timings: ["hours", "time"], hours: ["hours", "time"], kab: ["when", "time"], कब: ["when", "time"], samay: ["time"], समय: ["time"], open: ["hours", "open"], khulta: ["open", "hours"],
  kahan: ["where", "location", "address"], kaha: ["where", "location"], कहाँ: ["where", "location"], address: ["location", "address"], branch: ["location", "branch"], shehar: ["city", "location"], शहर: ["city", "location"],
  delivery: ["delivery", "shipping"], shipping: ["delivery", "shipping"], dispatch: ["delivery"],
  payment: ["payment", "pay"], pay: ["payment"], upi: ["payment", "upi"], emi: ["emi", "loan", "finance"], loan: ["loan", "finance"], लोन: ["loan", "finance"], kist: ["emi"],
  support: ["support", "service", "help"], service: ["service", "support"], help: ["support", "help"], madad: ["help", "support"], मदद: ["help", "support"], complaint: ["complaint", "support"], shikayat: ["complaint"], शिकायत: ["complaint"],
  saal: ["year"], sal: ["year"], साल: ["year"], years: ["year"], mahina: ["month"], महीना: ["month"],
  oop: ["object", "oriented"], oops: ["object", "oriented"], ml: ["machine", "learning"], db: ["database"], api: ["api", "interface"],
  discount: ["discount", "offer"], offer: ["offer", "discount"], chhoot: ["discount"], छूट: ["discount"],
  // Everyday business words (any industry)
  rent: ["rent", "rental", "lease"], rental: ["rent"], lease: ["rent", "lease"], kiraya: ["rent"], kiraye: ["rent"], किराया: ["rent"], किराए: ["rent"],
  flat: ["flat", "apartment"], apartment: ["flat", "apartment"], bhk: ["bhk", "flat"], ghar: ["home", "house"], घर: ["home", "house"], makan: ["house", "home"], मकान: ["house", "home"], house: ["house", "home"], home: ["home", "house"],
  doctor: ["doctor", "dr"], dr: ["doctor"], physician: ["doctor"], डॉक्टर: ["doctor"], daktar: ["doctor"], clinic: ["clinic", "hospital"], hospital: ["hospital", "clinic"],
  schedule: ["hours", "time", "appointment"], visit: ["visit", "appointment"], reschedule: ["appointment", "change"], consultation: ["appointment", "consultation"], consult: ["appointment", "consultation"],
  cost: ["price", "cost"], price: ["price", "cost"], prices: ["price", "cost"], tariff: ["price"], quote: ["price", "quote"], quotation: ["price", "quote"], budget: ["budget", "price"], paisa: ["price", "money"], paise: ["price", "money"], पैसे: ["price", "money"],
  location: ["location", "address"], located: ["location", "address"], where: ["location"], map: ["location"], directions: ["location"], pata: ["address"], पता: ["address"],
  phone: ["phone", "contact", "number"], mobile: ["phone", "number"], contact: ["contact", "phone"], whatsapp: ["whatsapp", "phone"], email: ["email", "contact"], call: ["call", "phone"],
  close: ["hours", "close"], closed: ["hours", "close"], holiday: ["holiday", "hours"], sunday: ["sunday", "weekend"], weekend: ["weekend", "sunday"], chutti: ["holiday"], छुट्टी: ["holiday"],
  warranty: ["warranty"], repair: ["repair", "service"], fix: ["repair"], kharab: ["repair", "broken"], खराब: ["repair", "broken"], broken: ["repair", "broken"], install: ["install", "installation"], installation: ["install"],
  deliver: ["delivery"], courier: ["delivery"], parcel: ["delivery"], order: ["order", "booking"], purchase: ["buy", "order"], buy: ["buy", "purchase"], kharidna: ["buy"], खरीदना: ["buy"], sell: ["sell"], bechna: ["sell"], बेचना: ["sell"],
  insurance: ["insurance"], bima: ["insurance"], बीमा: ["insurance"], documents: ["document"], papers: ["document"], kagaz: ["document"], कागज: ["document"],
  ticket: ["ticket", "booking"], flight: ["flight", "ticket"], hotel: ["hotel", "stay"], stay: ["hotel", "stay"], trip: ["trip", "travel", "package"], tour: ["tour", "package", "trip"], package: ["package", "plan"], plan: ["plan", "package"],
  course: ["course", "class"], class: ["class", "course"], batch: ["batch", "class"], admission: ["admission", "enroll"], enroll: ["admission"], syllabus: ["syllabus", "course"],
  return: ["return", "refund"], exchange: ["exchange", "return"],
  emergency: ["emergency", "urgent"], urgent: ["urgent", "emergency"], jaldi: ["urgent"], जल्दी: ["urgent"],
  salary: ["salary", "pay"], job: ["job", "career"], career: ["career", "job"], naukri: ["job"], नौकरी: ["job"],
};

// ------------------------------------------------------------------ Devanagari → Roman + phonetic keys

const CONSONANTS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n", ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n", प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", ळ: "l", व: "v",
  श: "sh", ष: "sh", स: "s", ह: "h", क़: "q", ख़: "kh", ग़: "g", ज़: "z", ड़: "r", ढ़: "rh", फ़: "f", य़: "y",
};
const VOWELS: Record<string, string> = { अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo", ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऑ: "o", ऍ: "e" };
const SIGNS: Record<string, string> = { "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e" };
const NUKTA = "़";
const VIRAMA = "्";

/**
 * Devanagari word → Hinglish spelling, with Hindi schwa deletion (the inherent "a" is dropped at the end of a
 * word and in the middle where Hindi speakers drop it): कमरा → kamraa, किराया → kiraayaa, समय → samay.
 */
export function transliterate(word: string): string {
  const chars = [...word.normalize("NFC")];
  type Syl = { c: string; v: string; inherent: boolean } | { c: ""; v: string; inherent: false };
  const syl: Syl[] = [];
  let tail = "";
  for (let i = 0; i < chars.length; i++) {
    let ch = chars[i];
    if (chars[i + 1] === NUKTA) {
      ch = (ch + NUKTA).normalize("NFC");
      i++;
    }
    const cons = CONSONANTS[ch] ?? CONSONANTS[ch.normalize("NFD")[0]];
    if (cons !== undefined) {
      syl.push({ c: cons, v: "a", inherent: true });
    } else if (ch in SIGNS && syl.length) {
      const last = syl[syl.length - 1];
      last.v = SIGNS[ch];
      last.inherent = false;
    } else if (ch === VIRAMA && syl.length) {
      const last = syl[syl.length - 1];
      last.v = "";
      last.inherent = false;
    } else if (ch in VOWELS) {
      syl.push({ c: "", v: VOWELS[ch], inherent: false });
    } else if (ch === "ं" || ch === "ँ") {
      if (syl.length) syl[syl.length - 1].v += "n";
      else tail += "n";
    } else if (ch === "ः") {
      if (syl.length) syl[syl.length - 1].v += "h";
    } else if (/[0-9a-z]/i.test(ch)) tail += ch.toLowerCase();
  }
  if (!syl.length) return tail;
  // Final inherent vowel is silent (समय → samay); a lone consonant keeps it (न → na).
  const last = syl[syl.length - 1];
  if (last.inherent && syl.length > 1) last.v = "";
  // Medial schwa deletion, right to left: V C(a) C V → drop the a (कमरा → kamraa, समझना → samajhnaa).
  for (let i = syl.length - 2; i >= 1; i--) {
    const s = syl[i];
    if (!s.inherent || s.v !== "a") continue;
    const prev = syl[i - 1];
    const next = syl[i + 1];
    if (prev.v && next.c && next.v) {
      s.v = "";
      i--; // never two deletions in a row
    }
  }
  return syl.map((x) => x.c + x.v).join("") + tail;
}

/**
 * Spelling-independent key for Roman (Hinglish or English) words: long vowels shortened, aspirates and
 * doubled letters collapsed, so keemat/kimat, makaan/makan, kiraaya/kiraya get the same key.
 */
export function phoneticKey(roman: string): string {
  return roman
    .toLowerCase()
    .replace(/ph/g, "f").replace(/w/g, "v").replace(/q/g, "k").replace(/z/g, "j").replace(/ck/g, "k").replace(/c(?!h)/g, "k")
    .replace(/([kgcjtdpbs])h/g, "$1")
    .replace(/aa/g, "a").replace(/ee|ii/g, "i").replace(/oo|uu/g, "u").replace(/ai|ei/g, "e").replace(/au|ou/g, "o")
    .replace(/(.)\1+/g, "$1")
    .replace(/(?<=..)[ah]$/, "");
}

const DEVANAGARI = /[\u0900-\u097F]/;
/** Synonyms found by spelling variant too ("keemat", "kimat", "कीमत" all → price). */
const SYN_BY_KEY = new Map<string, string[]>();
for (const [k, v] of Object.entries(SYNONYMS)) {
  const key = phoneticKey(DEVANAGARI.test(k) ? transliterate(k) : k);
  if (key.length >= 3) SYN_BY_KEY.set(key, [...new Set([...(SYN_BY_KEY.get(key) ?? []), ...v])]);
}

/**
 * Light English stemmer: plural / -ing / -ed / final e removed, so "language", "languages", "coding",
 * "code", "programming" and "program" meet. Non-Latin words are kept as they are.
 */
export function stem(w: string): string {
  if (!/^[a-z]+$/.test(w) || w.length < 3) return w;
  let s = w;
  if (s.length > 5 && s.endsWith("ies")) s = `${s.slice(0, -3)}y`;
  else if (/(ss|sh|ch|x|z)es$/.test(s)) s = s.slice(0, -2);
  else if (s.length > 6 && s.endsWith("ings")) s = s.slice(0, -4);
  else if (s.length > 5 && s.endsWith("ing")) s = s.slice(0, -3);
  else if (s.length > 3 && s.endsWith("ed")) s = s.slice(0, -2);
  else if (s.endsWith("s") && !/(ss|us|is)$/.test(s)) s = s.slice(0, -1);
  if (/([b-df-hj-np-tv-z])\1$/.test(s) && !/(ll|ss|zz)$/.test(s)) s = s.slice(0, -1);
  if (s.length > 2 && s.endsWith("e") && !s.endsWith("ee")) s = s.slice(0, -1);
  return s;
}

/** Technical names that lose their meaning when punctuation is stripped (C++, C#, .NET, Node.js …). */
const TECH: [RegExp, string][] = [
  [/c\+\+/g, " cplusplus "],
  [/(^|[^a-z])c#/g, "$1 csharp "],
  [/(^|[^a-z])f#/g, "$1 fsharp "],
  [/\.net\b/g, " dotnet "],
  [/\bnode\s?\.?\s?js\b/g, " nodejs "],
  [/\bnext\.?js\b/g, " nextjs "],
  [/\breact\.?js\b/g, " react "],
  [/\bvue\.?js\b/g, " vue "],
  [/\bjs\b/g, " javascript "],
  [/\bts\b/g, " typescript "],
  [/\bai\/ml\b/g, " ai ml "],
];
/** "2BHK", "10am", "5nights" → "2 bhk", "10 am", "5 nights" (numbers glued to a unit). */
const normalize = (text: string) => TECH.reduce((t, [re, to]) => t.replace(re, to), text.toLowerCase().normalize("NFKC")).replace(/\b(\d+)([a-z]{2,})\b/g, "$1 $2");

/**
 * One group per meaningful word: the word (stemmed) plus its synonyms (stemmed too, so "मीटरिंग" →
 * "meter" matches "metering" in a document). A query word counts as found if any member is found.
 */
export function termGroups(text: string): string[][] {
  // \p{M}: Devanagari vowel signs (matras) are combining marks, not letters.
  const words = normalize(text).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const out: string[][] = [];
  for (const w of words) {
    if (STOP.has(w) || (w.length < 2 && !/\d/.test(w))) continue;
    const deva = DEVANAGARI.test(w);
    const roman = deva ? transliterate(w) : w;
    if (deva && STOP.has(roman)) continue; // "kya", "hai" written in Devanagari
    const key = /^[a-z]+$/.test(roman) && roman.length >= 3 ? phoneticKey(roman) : "";
    const syn = SYNONYMS[w] ?? SYNONYMS[roman] ?? (key ? SYN_BY_KEY.get(key) : undefined) ?? [];
    out.push([...new Set([stem(w), ...(deva && roman ? [stem(roman)] : []), ...syn.map(stem), ...(key.length >= 3 ? [`~${key}`] : [])])]);
  }
  return out;
}

/** Flat token list (documents are indexed with every synonym). */
export function tokenize(text: string): string[] {
  return termGroups(text).flat();
}
