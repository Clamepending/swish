// /bingo: the ready-made squares, and who gets what on their card. No imports, so tests run it as it is.
//
// A card is 24 entries, read row by row around a free middle square. An entry is a ready-made square ("f12": number 12 of the friends ideas)
// or the number of one that somebody wrote. Links store these codes, so never reorder or remove an idea: only add at the end.

export type Pack = "friends" | "goals" | "world";
export const BINGO_YEAR = 2027, SQUARE_MAX = 44, CARD = 24;
export const PACKS: Record<Pack, { label: string; title: string; squares: string[] }> = {
  friends: {
    label: "Friends", title: "Ideas for a friend group bingo card",
    squares: [
      "Someone moves house", "All of us in one place", "Someone gets a pet", "A trip we actually take", "Someone cuts their own hair", "The group chat gets renamed",
      "Someone misses a flight", "A birthday nobody forgets", "Someone starts a podcast", "We cook dinner together", "Someone runs a race", "A plan made and cancelled in one day",
      "Someone gets a new job", "Matching outfits, by accident", "Someone falls asleep at a party", "We try a sport none of us can play", "Someone learns to drive", "A surprise visit",
      "Someone gets a tattoo", "We finish a whole board game", "Someone loses their phone", "A road trip with a wrong turn", "Someone goes viral", "We see a band live",
      "Someone gets engaged", "Karaoke happens", "Someone takes up baking", "A photo with everyone in it", "Someone quits social media, then returns", "We stay up for a sunrise",
      "Someone breaks a bone", "A new friend joins the group", "Someone cries at a film", "We go camping", "Someone buys something ridiculous", "An inside joke from 2026 comes back",
      "Someone is over an hour late", "Game night, twice in a month", "Someone meets a celebrity", "We swim in the sea", "Someone starts learning a language", "A picnic that gets rained on",
      "Someone orders for the whole table", "We say we should do this more often", "Someone changes their hair colour", "A reunion with an old friend", "Someone wins something", "We plan 2028 before December",
    ],
  },
  goals: {
    label: "My goals", title: "Goal ideas for a 2027 bingo card",
    squares: [
      "Read 12 books", "Cook a new recipe every month", "Go somewhere I've never been", "Run 5 km without stopping", "Call a friend every week", "Save a month's pay",
      "Learn 10 songs", "Go a week without takeaway", "See a sunrise", "Plant something that lives", "Clear out one room", "Take a class",
      "Go to the dentist", "Write a letter by hand", "Swim outdoors", "Finish a half-done project", "A weekend with no phone", "Host a dinner",
      "Learn to say no", "Visit a museum", "Get up early for a month", "Back up my photos", "Give blood", "Try a new sport",
      "Walk 10,000 steps, 30 days in a row", "Print photos from this year", "Volunteer for a day", "Learn a card trick", "See an old friend", "Sleep 8 hours, 7 nights running",
      "Fix something myself", "Go to a gig", "Keep a diary for a month", "Learn a dance", "Bake bread", "Take a day off for no reason",
      "Go on a solo trip", "Say yes to something scary", "Learn 100 words of a language", "Hike up a hill", "Pay off a debt", "Finish a jigsaw",
    ],
  },
  world: {
    label: "The world", title: "2027 bingo card predictions",
    squares: [
      "A film nobody expected is a hit", "An app changes its logo, people hate it", "A band gets back together", "A song from the 80s is number one again", "Everyone watches the same show", "A phone with buttons sells out",
      "A big app goes down for a whole day", "The eclipse in August is on every screen", "An outsider wins the Women's World Cup", "An animal escapes and becomes famous", "A new word we all use by summer", "A snack that sells out everywhere",
      "The hottest day on record, again", "A robot falls over on live TV", "A sequel nobody asked for", "A celebrity couple surprises everyone", "A painting sells for a silly price", "A world record in something odd",
      "Low-rise jeans, again", "An apology video", "A lost thing turns up in a museum", "Snow somewhere it never snows", "A meme from January is dead by March", "A new country is on everyone's travel list",
      "A game everyone plays for two weeks", "A film over three hours long", "A live TV mistake we all rewatch", "A new species is found", "A company brings back an old favourite", "A dance that everyone's mum learns",
      "A book is suddenly everywhere", "An AI says something it shouldn't", "An advert makes people cry", "Something old is cool again", "A photo turns out to be fake", "A game is delayed",
      "An awards show moment", "A spacecraft lands on the Moon", "A colour of the year nobody likes", "A tiny dog wins a big prize", "A city bans something surprising", "A festival turns to mud",
    ],
  },
};
const LETTER: Record<string, Pack> = { f: "friends", g: "goals", w: "world" };
export function starterText(code: string): string | null {
  const m = /^([fgw])(0|[1-9]\d{0,2})$/.exec(code);
  return m ? PACKS[LETTER[m[1]]].squares[Number(m[2])] ?? null : null;
}
const starters = (pack: Pack) => PACKS[pack].squares.map((_, i) => pack[0] + i);
const isStarter = (code: string) => /^[fgw]/.test(code);

function shuffle<T>(list: T[]): T[] {
  const l = [...list];
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l;
}

// A new card: what people wrote first, then ready-made squares. Nothing that has already happened, as long as there's enough left.
export function deal(written: string[], pack: Pack, marked: Set<string>): string[] {
  const open = (l: string[]) => shuffle(l.filter((x) => !marked.has(x))), gone = (l: string[]) => shuffle(l.filter((x) => marked.has(x)));
  const mine = open(written).slice(0, CARD), ready = starters(pack);
  return shuffle(mine.concat([...open(ready), ...gone(ready)].slice(0, CARD - mine.length)));
}

// The maker's own card, with an idea in each empty or repeated square.
export function fill(card: (string | null)[], pack: Pack): string[] {
  const seen = new Set<string>(), kept = card.map((x) => (x && !seen.has(x) && seen.add(x) ? x : null)), spare = shuffle(starters(pack).filter((x) => !seen.has(x)));
  return kept.map((x) => x ?? spare.pop()!);
}

// Somebody wrote a square: it takes the place of a ready-made one that hasn't happened. null if there's none left on this card.
export function swapIn(card: string[], code: string, marked: Set<string>): string[] | null {
  const at = shuffle(card.flatMap((x, i) => (isStarter(x) && !marked.has(x) ? [i] : [])))[0];
  return at === undefined || card.includes(code) ? null : card.map((x, i) => (i === at ? code : x));
}

// A square was taken off: a ready-made one takes its place. null if it wasn't on this card.
export function swapOut(card: string[], code: string, pack: Pack): string[] | null {
  return card.includes(code) ? fill(card.map((x) => (x === code ? null : x)), pack) : null;
}
