import type { ActivityType } from '@shared/models/index.js';
import type { AppLocale } from '@shared/i18n/index.js';
import type { MotifKey } from './artwork/index.js';

export type LocalText = Record<AppLocale, string>;

export interface DemoOption {
  label: LocalText;
  motif?: MotifKey;
  colorHex?: string;
  /** Draw the picture this many times, for "which group has more?" */
  repeat?: number;
}

/** What the question is about: pictures, one letter, a written sign, or pictures with a sign */
export interface DemoCue {
  motifs?: Array<MotifKey | 'gap'>;
  colorHex?: string;
  /** Number the pictures 1, 2, 3 as steps */
  numbered?: boolean;
  letter?: string;
  sign?: LocalText;
}

export interface DemoQuestion {
  prompt: LocalText;
  /** Something the learner must hear before the question, such as a story or two steps */
  lead?: LocalText;
  cue: DemoCue;
  options: [DemoOption, DemoOption];
  correctIndex: 0 | 1;
}

/** One tutorial: a question shown being answered, then one like it for the learner to try. */
export interface Lesson {
  watch: DemoQuestion;
  tryIt: DemoQuestion;
  ask: LocalText;
  /** Counted aloud, one picture at a time */
  count?: LocalText[];
  /** Why the answer is right */
  think?: LocalText;
  tap: LocalText;
}

export const text = (en: string, ms: string): LocalText => ({ en, ms });

const pic = (motif: MotifKey, en: string, ms: string, colorHex?: string): DemoOption => ({
  motif,
  label: text(en, ms),
  colorHex,
});
const group = (motif: MotifKey, repeat: number): DemoOption => ({
  motif,
  repeat,
  label: text(String(repeat), String(repeat)),
});
/** An answer that is only words or a number */
const words = (en: string, ms = en): DemoOption => ({ label: text(en, ms) });

const ONE = text('One!', 'Satu!');
const TWO = text('Two!', 'Dua!');
const THREE = text('Three!', 'Tiga!');

const STARTS_WITH_LETTER: Lesson = {
  watch: {
    prompt: text('Which one starts with D?', 'Yang mana bermula dengan D?'),
    cue: { letter: 'D' },
    options: [pic('tree', 'Tree', 'Tree'), pic('dog', 'Dog', 'Dog')],
    correctIndex: 1,
  },
  tryIt: {
    prompt: text('Which one starts with R?', 'Yang mana bermula dengan R?'),
    cue: { letter: 'R' },
    options: [pic('rabbit', 'Rabbit', 'Rabbit'), pic('hat', 'Hat', 'Hat')],
    correctIndex: 0,
  },
  ask: text(
    'Look at the letter D. Which one starts with D?',
    'Lihat huruf D. Yang mana bermula dengan D?',
  ),
  think: text('Dog! Dog starts with D.', 'Dog! Dog bermula dengan D.'),
  tap: text('So we tap the dog.', 'Jadi kita sentuh gambar anjing.'),
};

const COUNT_TO_TWO: Lesson = {
  watch: {
    prompt: text('How many cats?', 'Berapa ekor kucing?'),
    cue: { motifs: ['cat', 'cat'] },
    options: [words('1'), words('2')],
    correctIndex: 1,
  },
  tryIt: {
    prompt: text('How many frogs?', 'Berapa ekor katak?'),
    cue: { motifs: ['frog', 'frog', 'frog'] },
    options: [words('3'), words('5')],
    correctIndex: 0,
  },
  ask: text('Look at the cats. How many cats?', 'Lihat kucing ini. Berapa ekor kucing?'),
  count: [ONE, TWO],
  tap: text('Two cats! So we tap number two.', 'Dua ekor! Jadi kita sentuh nombor dua.'),
};

const SAME_PICTURE: Lesson = {
  watch: {
    prompt: text('Find the same picture.', 'Cari gambar yang sama.'),
    cue: { motifs: ['dog'] },
    options: [pic('cake', 'Cake', 'Kek'), pic('dog', 'Dog', 'Anjing')],
    correctIndex: 1,
  },
  tryIt: {
    prompt: text('Find the same picture.', 'Cari gambar yang sama.'),
    cue: { motifs: ['tree'] },
    options: [pic('tree', 'Tree', 'Pokok'), pic('fish', 'Fish', 'Ikan')],
    correctIndex: 0,
  },
  ask: text(
    'Look! This is a dog. Can we find the same picture?',
    'Lihat! Ini anjing. Boleh kita cari gambar yang sama?',
  ),
  think: text('Here is a dog too. They are the same!', 'Ini pun anjing. Gambarnya sama!'),
  tap: text('So we tap the dog.', 'Jadi kita sentuh gambar anjing.'),
};

/** For question sets educators add themselves, where only the type is known */
export const LESSON_BY_TYPE: Record<ActivityType, Lesson> = {
  LITERACY: STARTS_WITH_LETTER,
  NUMERACY: COUNT_TO_TWO,
  VISUAL_MATCHING: SAME_PICTURE,
};

/**
 * One tutorial per built-in activity, each teaching the kind of thinking that activity asks for.
 * The examples are deliberately not in the question bank, so a tutorial never gives an answer away.
 */
export const LESSON_BY_CODE: Record<string, Lesson> = {
  /* ---------- Early years ---------- */
  'LIT-01': STARTS_WITH_LETTER,
  'NUM-01': COUNT_TO_TWO,
  'VIS-01': {
    watch: {
      prompt: text('Find the same shape and colour.', 'Cari bentuk dan warna yang sama.'),
      cue: { motifs: ['triangle'], colorHex: '#34B86A' },
      options: [
        pic('circle', 'Yellow Circle', 'Bulatan Kuning', '#FFC53D'),
        pic('triangle', 'Green Triangle', 'Segi Tiga Hijau', '#34B86A'),
      ],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('Find the same shape and colour.', 'Cari bentuk dan warna yang sama.'),
      cue: { motifs: ['square'], colorHex: '#9B5DE5' },
      options: [
        pic('square', 'Purple Square', 'Segi Empat Ungu', '#9B5DE5'),
        pic('circle', 'Orange Circle', 'Bulatan Oren', '#FF8A3D'),
      ],
      correctIndex: 0,
    },
    ask: text(
      'This is a green triangle. Can we find the same shape and colour?',
      'Ini segi tiga hijau. Boleh kita cari bentuk dan warna yang sama?',
    ),
    think: text(
      'This one is green. It has three sides too. They are the same!',
      'Yang ini hijau. Ia juga ada tiga sisi. Bentuknya sama!',
    ),
    tap: text('So we tap the green triangle.', 'Jadi kita sentuh segi tiga hijau.'),
  },
  'EY-LIT-01': {
    watch: {
      prompt: text('Which one starts with the F sound?', 'Yang mana bermula dengan bunyi F?'),
      cue: { letter: 'F' },
      options: [pic('hat', 'Hat', 'Hat'), pic('fish', 'Fish', 'Fish')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('Which one starts with the T sound?', 'Yang mana bermula dengan bunyi T?'),
      cue: { letter: 'T' },
      options: [pic('tomato', 'Tomato', 'Tomato'), pic('dog', 'Dog', 'Dog')],
      correctIndex: 0,
    },
    ask: text(
      'Every letter has a sound. Which one starts with the F sound?',
      'Setiap huruf ada bunyinya. Yang mana bermula dengan bunyi F?',
    ),
    think: text(
      'Say the word fish. Fish starts with the F sound.',
      'Sebut perkataan fish. Fish bermula dengan bunyi F.',
    ),
    tap: text('So we tap the fish.', 'Jadi kita sentuh gambar ikan.'),
  },
  'EY-VIS-01': {
    watch: {
      prompt: text('Which one is blue?', 'Yang mana berwarna biru?'),
      cue: { motifs: ['paint'], colorHex: '#2F9BFF' },
      options: [pic('tomato', 'Tomato', 'Tomato'), pic('water', 'Water drop', 'Titisan air')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('Which one is red?', 'Yang mana berwarna merah?'),
      cue: { motifs: ['paint'], colorHex: '#EF3E46' },
      options: [pic('apple', 'Apple', 'Epal'), pic('banana', 'Banana', 'Pisang')],
      correctIndex: 0,
    },
    ask: text(
      'Look at this colour. It is blue. Which one is blue too?',
      'Lihat warna ini. Warnanya biru. Yang mana juga berwarna biru?',
    ),
    think: text(
      'The water drop is blue. The colours match!',
      'Titisan air ini biru. Warnanya sepadan!',
    ),
    tap: text('So we tap the water drop.', 'Jadi kita sentuh titisan air.'),
  },
  'EY-NUM-01': {
    watch: {
      prompt: text('How many birds?', 'Berapa ekor burung?'),
      cue: { motifs: ['bird', 'bird', 'bird'] },
      options: [words('2'), words('3')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('How many fish?', 'Berapa ekor ikan?'),
      cue: { motifs: ['fish', 'fish', 'fish', 'fish'] },
      options: [words('4'), words('6')],
      correctIndex: 0,
    },
    ask: text(
      'Look at the birds. Point to each one and count with me.',
      'Lihat burung ini. Tunjuk setiap satu dan kira bersama saya.',
    ),
    count: [ONE, TWO, THREE],
    tap: text('Three birds! So we tap number three.', 'Tiga ekor! Jadi kita sentuh nombor tiga.'),
  },
  'EY-NUM-02': {
    watch: {
      prompt: text('What comes next?', 'Apa yang seterusnya?'),
      cue: { motifs: ['cat', 'dog', 'cat', 'gap'] },
      options: [pic('cat', 'Cat', 'Kucing'), pic('dog', 'Dog', 'Anjing')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('What comes next?', 'Apa yang seterusnya?'),
      cue: { motifs: ['flower', 'tree', 'flower', 'gap'] },
      options: [pic('tree', 'Tree', 'Pokok'), pic('flower', 'Flower', 'Bunga')],
      correctIndex: 0,
    },
    ask: text('Cat, dog, cat. What comes next?', 'Kucing, anjing, kucing. Apa yang seterusnya?'),
    think: text(
      'Cat, dog, cat, dog. The pattern goes again and again!',
      'Kucing, anjing, kucing, anjing. Coraknya berulang-ulang!',
    ),
    tap: text('The dog comes next. So we tap the dog.', 'Anjing seterusnya. Jadi sentuh anjing.'),
  },
  'EY-LIFE-01': {
    watch: {
      prompt: text('It is raining. What do we need?', 'Hari hujan. Apa yang kita perlukan?'),
      cue: { motifs: ['rain'] },
      options: [pic('cup', 'Cup', 'Cawan'), pic('umbrella', 'Umbrella', 'Payung')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text(
        'We are going outside. What goes on our feet?',
        'Kita hendak keluar. Apa yang dipakai di kaki?',
      ),
      cue: { motifs: ['door'] },
      options: [pic('shoe', 'Shoes', 'Kasut'), pic('spoon', 'Spoon', 'Sudu')],
      correctIndex: 0,
    },
    ask: text(
      'We do things every day. It is raining. What do we need?',
      'Kita buat macam-macam setiap hari. Hari hujan. Apa yang kita perlukan?',
    ),
    think: text(
      'An umbrella keeps us dry in the rain.',
      'Payung memastikan kita tidak basah ketika hujan.',
    ),
    tap: text('So we tap the umbrella.', 'Jadi kita sentuh payung.'),
  },
  'EY-SEL-01': {
    watch: {
      prompt: text('Which face looks surprised?', 'Wajah mana yang terkejut?'),
      cue: { sign: text('Surprised', 'Terkejut') },
      options: [pic('calm', 'Calm', 'Tenang'), pic('surprised', 'Surprised', 'Terkejut')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('Which face looks angry?', 'Wajah mana yang marah?'),
      cue: { sign: text('Angry', 'Marah') },
      options: [pic('angry', 'Angry', 'Marah'), pic('happy', 'Happy', 'Gembira')],
      correctIndex: 0,
    },
    ask: text(
      'Faces show how we feel. Which face looks surprised?',
      'Wajah menunjukkan perasaan kita. Wajah mana yang terkejut?',
    ),
    think: text(
      'Big eyes and an open mouth. This face is surprised!',
      'Mata besar dan mulut terbuka. Wajah ini terkejut!',
    ),
    tap: text('So we tap the surprised face.', 'Jadi kita sentuh wajah yang terkejut.'),
  },
  'EY-COM-01': {
    watch: {
      prompt: text('You are hungry. What do you ask for?', 'Kamu lapar. Apa yang kamu minta?'),
      cue: { motifs: ['plate'] },
      options: [
        pic('drum', 'Drum please', 'Minta dram'),
        pic('cookie', 'Food please', 'Minta makanan'),
      ],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text(
        'You want to read. What do you ask for?',
        'Kamu mahu membaca. Apa yang kamu minta?',
      ),
      cue: { motifs: ['sofa'] },
      options: [
        pic('book', 'Book please', 'Minta buku'),
        pic('umbrella', 'Umbrella please', 'Minta payung'),
      ],
      correctIndex: 0,
    },
    ask: text(
      'A picture can speak for you. You are hungry. What do you ask for?',
      'Gambar boleh bercakap untuk kamu. Kamu lapar. Apa yang kamu minta?',
    ),
    think: text(
      'This card says food please. Now people know what you need!',
      'Kad ini meminta makanan. Sekarang orang tahu apa yang kamu perlukan!',
    ),
    tap: text('So we tap food please.', 'Jadi kita sentuh minta makanan.'),
  },
  'EY-CAT-01': {
    watch: {
      prompt: text('Which one is food too?', 'Yang mana juga makanan?'),
      cue: { motifs: ['cake', 'watermelon'] },
      options: [pic('umbrella', 'Umbrella', 'Payung'), pic('cookie', 'Cookie', 'Biskut')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('Which one can we ride too?', 'Yang mana juga boleh kita naiki?'),
      cue: { motifs: ['car', 'bus'] },
      options: [pic('train', 'Train', 'Kereta api'), pic('flower', 'Flower', 'Bunga')],
      correctIndex: 0,
    },
    ask: text(
      'Cake and watermelon are food. They go together. Which one is food too?',
      'Kek dan tembikai ialah makanan. Ia satu kumpulan. Yang mana juga makanan?',
    ),
    think: text('We can eat a cookie. A cookie is food!', 'Biskut boleh dimakan. Biskut makanan!'),
    tap: text('So we tap the cookie.', 'Jadi kita sentuh biskut.'),
  },

  /* ---------- Primary ---------- */
  'LIT-02': {
    watch: {
      prompt: text('Which picture shows "Walk"?', 'Gambar mana menunjukkan "Walk"?'),
      cue: { sign: text('Walk', 'Walk') },
      options: [pic('bed', 'Rest', 'Rest'), pic('walk', 'Walk', 'Walk')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('Which picture shows "Wave"?', 'Gambar mana menunjukkan "Wave"?'),
      cue: { sign: text('Wave', 'Wave') },
      options: [pic('wave', 'Wave', 'Wave'), pic('book', 'Read', 'Read')],
      correctIndex: 0,
    },
    ask: text(
      'This word is walk. It is something we do. Which picture shows walk?',
      'Perkataan ini walk. Ia perbuatan kita. Gambar mana menunjukkan walk?',
    ),
    think: text('This person is walking. That is walk!', 'Orang ini sedang berjalan. Itulah walk!'),
    tap: text('So we tap walk.', 'Jadi kita sentuh walk.'),
  },
  'NUM-02': {
    watch: {
      prompt: text('Which group has more?', 'Kumpulan mana lebih banyak?'),
      cue: { sign: text('More', 'Lebih banyak') },
      options: [group('cookie', 2), group('cookie', 4)],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('Which group has more?', 'Kumpulan mana lebih banyak?'),
      cue: { sign: text('More', 'Lebih banyak') },
      options: [group('duck', 5), group('duck', 2)],
      correctIndex: 0,
    },
    ask: text(
      'More means a bigger number. Which group has more cookies?',
      'Lihat kedua-dua kumpulan. Mana lebih banyak biskut?',
    ),
    think: text(
      'Two cookies here. Four cookies there. Four is more!',
      'Di sini dua biskut. Di sana empat biskut. Empat lebih banyak!',
    ),
    tap: text('So we tap the group with four.', 'Jadi kita sentuh kumpulan empat.'),
  },
  'VIS-02': {
    watch: {
      prompt: text('Which face is angry?', 'Wajah mana yang marah?'),
      cue: { sign: text('Angry', 'Marah') },
      options: [pic('calm', 'Calm', 'Tenang'), pic('angry', 'Angry', 'Marah')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('Which face is tired?', 'Wajah mana yang letih?'),
      cue: { sign: text('Tired', 'Letih') },
      options: [pic('tired', 'Tired', 'Letih'), pic('happy', 'Happy', 'Gembira')],
      correctIndex: 0,
    },
    ask: text(
      'Look at the eyes and the mouth. Which face is angry?',
      'Lihat mata dan mulut. Wajah mana yang marah?',
    ),
    think: text(
      'The eyebrows point down. The mouth turns down. This face is angry.',
      'Keningnya ke bawah. Mulutnya ke bawah. Wajah ini marah.',
    ),
    tap: text('So we tap the angry face.', 'Jadi kita sentuh wajah yang marah.'),
  },
  'PRI-LIT-01': {
    watch: {
      prompt: text('Which word rhymes with cat?', 'Perkataan mana berima dengan cat?'),
      cue: { motifs: ['cat'], sign: text('Cat', 'Cat') },
      options: [pic('dog', 'Dog', 'Dog'), pic('hat', 'Hat', 'Hat')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('Which word rhymes with star?', 'Perkataan mana berima dengan star?'),
      cue: { motifs: ['star'], sign: text('Star', 'Star') },
      options: [pic('car', 'Car', 'Car'), pic('fish', 'Fish', 'Fish')],
      correctIndex: 0,
    },
    ask: text(
      'Listen to the sounds in the word. Which word rhymes with cat?',
      'Dengar bunyi dalam perkataan. Perkataan mana berima dengan cat?',
    ),
    think: text('Cat. Hat. They sound the same at the end!', 'Cat. Hat. Bunyi hujungnya sama!'),
    tap: text('So we tap hat.', 'Jadi kita sentuh hat.'),
  },
  'PRI-LIT-02': {
    watch: {
      prompt: text('What pet does Lina have?', 'Apakah haiwan peliharaan Lina?'),
      cue: { motifs: ['bowl'], sign: text('Lina feeds her cat.', 'Lina memberi kucingnya makan.') },
      options: [pic('fish', 'A fish', 'Ikan'), pic('cat', 'A cat', 'Kucing')],
      correctIndex: 1,
    },
    tryIt: {
      lead: text('Adam eats a banana.', 'Adam makan pisang.'),
      prompt: text('What does Adam eat?', 'Apa yang Adam makan?'),
      cue: { motifs: ['plate'], sign: text('Adam eats a banana.', 'Adam makan pisang.') },
      options: [pic('banana', 'A banana', 'Pisang'), pic('cake', 'A cake', 'Kek')],
      correctIndex: 0,
    },
    ask: text(
      'First, read the story. Lina feeds her cat. What pet does Lina have?',
      'Baca cerita ini. Lina memberi kucingnya makan. Apakah haiwan Lina?',
    ),
    think: text(
      'The answer is in the story. The story says cat.',
      'Jawapannya ada dalam cerita. Cerita itu menyebut kucing.',
    ),
    tap: text('So we tap the cat.', 'Jadi kita sentuh kucing.'),
  },
  'PRI-LIT-03': {
    watch: {
      prompt: text('Which word is missing?', 'Perkataan mana yang tiada?'),
      cue: { motifs: ['bird'], sign: text('The bird can ___.', 'The bird can ___.') },
      options: [words('write'), words('fly')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('Which word is missing?', 'Perkataan mana yang tiada?'),
      cue: { motifs: ['fish'], sign: text('The fish can ___.', 'The fish can ___.') },
      options: [words('swim'), words('sing')],
      correctIndex: 0,
    },
    ask: text(
      'One word is missing. What can the bird do?',
      'Satu perkataan tiada. Apa yang burung boleh buat?',
    ),
    think: text('The bird can fly. That makes sense!', 'The bird can fly. Ayat ini betul!'),
    tap: text('So we tap the word fly.', 'Jadi kita sentuh perkataan fly.'),
  },
  'PRI-NUM-01': {
    watch: {
      prompt: text('How much is 2 plus 1?', 'Berapakah 2 tambah 1?'),
      cue: { motifs: ['star', 'star', 'star'], sign: text('2 + 1', '2 + 1') },
      options: [words('4'), words('3')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('How much is 3 plus 1?', 'Berapakah 3 tambah 1?'),
      cue: { motifs: ['cookie', 'cookie', 'cookie', 'cookie'], sign: text('3 + 1', '3 + 1') },
      options: [words('4'), words('6')],
      correctIndex: 0,
    },
    ask: text(
      'Two plus one. Plus means we put them together. Let us count.',
      'Dua tambah satu. Tambah bermaksud kita gabungkan. Mari kita kira.',
    ),
    count: [ONE, TWO, THREE],
    tap: text(
      'Two plus one is three. So we tap number three.',
      'Dua tambah satu ialah tiga. Jadi kita sentuh nombor tiga.',
    ),
  },
  'PRI-NUM-02': {
    watch: {
      prompt: text('How much money is this?', 'Berapakah jumlah wang ini?'),
      cue: { motifs: ['money', 'money'], sign: text('RM2 + RM1', 'RM2 + RM1') },
      options: [words('RM4'), words('RM3')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('How much money is this?', 'Berapakah jumlah wang ini?'),
      cue: { motifs: ['money', 'money'], sign: text('RM5 + RM1', 'RM5 + RM1') },
      options: [words('RM6'), words('RM8')],
      correctIndex: 0,
    },
    ask: text(
      'We have RM2 and RM1. How much money is this?',
      'Kita ada RM2 dan RM1. Berapakah jumlahnya?',
    ),
    think: text(
      'Add the numbers together. RM2 and RM1 make RM3.',
      'Tambah nombornya. RM2 dan RM1 menjadi RM3.',
    ),
    tap: text('So we tap RM3.', 'Jadi kita sentuh RM3.'),
  },
  'PRI-NUM-03': {
    watch: {
      prompt: text('Which one is heavier?', 'Yang mana lebih berat?'),
      cue: { sign: text('Heavier', 'Lebih berat') },
      options: [pic('leaf', 'Leaf', 'Daun'), pic('car', 'Car', 'Kereta')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('Which one is longer?', 'Yang mana lebih panjang?'),
      cue: { motifs: ['ruler'], sign: text('Longer', 'Lebih panjang') },
      options: [pic('train', 'Train', 'Kereta api'), pic('pencil', 'Pencil', 'Pensel')],
      correctIndex: 0,
    },
    ask: text(
      'Heavier means it weighs more. Which one is heavier?',
      'Lebih berat bermaksud beratnya lebih. Yang mana lebih berat?',
    ),
    think: text(
      'A leaf is very light. A car is very heavy!',
      'Daun sangat ringan. Kereta sangat berat!',
    ),
    tap: text('So we tap the car.', 'Jadi kita sentuh kereta.'),
  },
  'PRI-EF-01': {
    watch: {
      prompt: text('What do we do first?', 'Apa yang kita buat dahulu?'),
      cue: { motifs: ['bag', 'bus'], numbered: true },
      options: [pic('bus', 'Get on the bus', 'Naik bas'), pic('bag', 'Take your bag', 'Ambil beg')],
      correctIndex: 1,
    },
    tryIt: {
      lead: text(
        'First, take a book. Second, sit on the chair.',
        'Pertama, ambil buku. Kedua, duduk.',
      ),
      prompt: text('What do we do second?', 'Apa yang kita buat kedua?'),
      cue: { motifs: ['book', 'chair'], numbered: true },
      options: [
        pic('chair', 'Sit on the chair', 'Duduk'),
        pic('book', 'Take a book', 'Ambil buku'),
      ],
      correctIndex: 0,
    },
    ask: text(
      'Listen to the steps. First, take your bag. Second, get on the bus. What do we do first?',
      'Dengar langkahnya. Pertama, ambil beg. Kedua, naik bas. Apa yang kita buat dahulu?',
    ),
    think: text(
      'The bag is step one. So the bag comes first.',
      'Beg ialah langkah satu. Jadi beg didahulukan.',
    ),
    tap: text('So we tap take your bag.', 'Jadi kita sentuh ambil beg.'),
  },
  'PRI-SEL-01': {
    watch: {
      prompt: text(
        'Your friend drops some books. What is a kind choice?',
        'Kawan kamu terjatuhkan buku. Apakah pilihan yang baik?',
      ),
      cue: { motifs: ['book', 'sad'] },
      options: [
        pic('run', 'Run past', 'Lari pergi'),
        pic('kind', 'Help your friend', 'Bantu kawan'),
      ],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text(
        'You bump into a friend. What is a kind choice?',
        'Kamu terlanggar kawan. Apakah pilihan yang baik?',
      ),
      cue: { motifs: ['surprised'] },
      options: [pic('please', 'Say sorry', 'Minta maaf'), pic('angry', 'Get angry', 'Marah')],
      correctIndex: 0,
    },
    ask: text(
      'Your friend drops some books. What is a kind choice?',
      'Kawan kamu terjatuhkan buku. Apakah pilihan yang baik?',
    ),
    think: text(
      'Helping makes our friend feel better. That is kind.',
      'Membantu membuat kawan berasa lebih baik. Itu baik.',
    ),
    tap: text('So we tap help your friend.', 'Jadi kita sentuh bantu kawan.'),
  },

  /* ---------- Secondary ---------- */
  'SEC-LIT-01': {
    watch: {
      prompt: text('What does this sign mean?', 'Apakah maksud papan tanda ini?'),
      cue: { sign: text('NO FOOD OR DRINK', 'NO FOOD OR DRINK') },
      options: [
        words('You can eat here', 'Boleh makan di sini'),
        words('Do not eat here', 'Jangan makan di sini'),
      ],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text('What does this door sign tell you to do?', 'Apa arahan pada pintu ini?'),
      cue: { motifs: ['door'], sign: text('PUSH', 'PUSH') },
      options: [words('Push the door', 'Tolak pintu'), words('Pull the door', 'Tarik pintu')],
      correctIndex: 0,
    },
    ask: text(
      'Read the words on the sign. No food or drink. What does this sign mean?',
      'Baca perkataan pada papan tanda. No food or drink. Apakah maksudnya?',
    ),
    think: text(
      'No food means we do not eat in this place.',
      'No food bermaksud kita tidak makan di tempat ini.',
    ),
    tap: text('So we choose: do not eat here.', 'Jadi kita pilih: jangan makan di sini.'),
  },
  'SEC-NUM-01': {
    watch: {
      prompt: text(
        'You have RM10. You spend RM4. How much is left?',
        'Kamu ada RM10. Kamu belanja RM4. Berapa baki?',
      ),
      cue: { motifs: ['money'], sign: text('RM10 − RM4', 'RM10 − RM4') },
      options: [words('RM5'), words('RM6')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text(
        'You have RM5. You spend RM2. How much is left?',
        'Kamu ada RM5. Kamu belanja RM2. Berapa baki?',
      ),
      cue: { motifs: ['money'], sign: text('RM5 − RM2', 'RM5 − RM2') },
      options: [words('RM3'), words('RM4')],
      correctIndex: 0,
    },
    ask: text(
      'You have RM10. You spend RM4. How much is left?',
      'Kamu ada RM10. Kamu belanja RM4. Berapa baki?',
    ),
    think: text(
      'Spending means we take away. RM10 take away RM4 leaves RM6.',
      'Belanja bermaksud kita tolak. RM10 tolak RM4 tinggal RM6.',
    ),
    tap: text('So we choose RM6.', 'Jadi kita pilih RM6.'),
  },
  'SEC-EF-01': {
    watch: {
      prompt: text(
        'Lunch starts at 12:00 and lasts 15 minutes. When does it end?',
        'Makan tengah hari bermula 12:00 selama 15 minit. Bila tamat?',
      ),
      cue: { motifs: ['clock'], sign: text('12:00 + 15 min', '12:00 + 15 min') },
      options: [words('12:50'), words('12:15')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text(
        'A film starts at 3:00 and lasts 1 hour. When does it end?',
        'Filem bermula 3:00 selama 1 jam. Bila tamat?',
      ),
      cue: { motifs: ['clock'], sign: text('3:00 + 1 hour', '3:00 + 1 jam') },
      options: [words('4:00'), words('5:00')],
      correctIndex: 0,
    },
    ask: text(
      'Lunch starts at 12:00 and lasts 15 minutes. When does it end?',
      'Makan tengah hari bermula 12:00 selama 15 minit. Bila tamat?',
    ),
    think: text(
      'Start at 12:00. Add 15 minutes. That makes 12:15.',
      'Mula pada 12:00. Tambah 15 minit. Jadi 12:15.',
    ),
    tap: text('So we choose 12:15.', 'Jadi kita pilih 12:15.'),
  },
  'SEC-COM-01': {
    watch: {
      prompt: text('Where do you wait for bus 12?', 'Di mana kamu tunggu bas 12?'),
      cue: { motifs: ['bus'], sign: text('Bus 12: Platform 2', 'Bas 12: Platform 2') },
      options: [words('Platform 4'), words('Platform 2')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text(
        'The crossing light is red. What do you do?',
        'Lampu lintasan merah. Apa yang kamu buat?',
      ),
      cue: { motifs: ['circle'], colorHex: '#EF3E46' },
      options: [
        words('Stop and wait', 'Berhenti dan tunggu'),
        words('Cross now', 'Lintas sekarang'),
      ],
      correctIndex: 0,
    },
    ask: text(
      'Read the board. Bus 12, platform 2. Where do you wait for bus 12?',
      'Baca papan. Bas 12, platform 2. Di mana kamu tunggu bas 12?',
    ),
    think: text(
      'The board says platform 2. That is where the bus stops.',
      'Papan itu menyebut platform 2. Di situlah bas berhenti.',
    ),
    tap: text('So we choose platform 2.', 'Jadi kita pilih platform 2.'),
  },
  'SEC-DIG-01': {
    watch: {
      prompt: text(
        'Someone online asks for your password. What do you do?',
        'Seseorang dalam talian minta kata laluan kamu. Apa yang kamu buat?',
      ),
      cue: { motifs: ['laptop', 'shield'] },
      options: [words('Send it', 'Hantar'), words('Keep it private', 'Rahsiakan')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text(
        'Someone online is rude to you. What do you do?',
        'Seseorang dalam talian biadab. Apa yang kamu buat?',
      ),
      cue: { motifs: ['laptop', 'sad'] },
      options: [
        words('Tell an adult you trust', 'Beritahu orang dewasa'),
        words('Be rude back', 'Balas dengan biadab'),
      ],
      correctIndex: 0,
    },
    ask: text(
      'Think about what is safe. Someone online asks for your password. What do you do?',
      'Fikir apa yang selamat. Seseorang minta kata laluan kamu. Apa yang kamu buat?',
    ),
    think: text(
      'A password is private. We do not give it to people online.',
      'Kata laluan ialah rahsia. Jangan beri kepada orang dalam talian.',
    ),
    tap: text('So we choose: keep it private.', 'Jadi kita pilih: rahsiakan.'),
  },
  'SEC-SEL-01': {
    watch: {
      prompt: text(
        'A teammate helps you finish a job. What do you say?',
        'Rakan membantu kamu siapkan kerja. Apa yang kamu kata?',
      ),
      cue: { motifs: ['kind'] },
      options: [
        words('That took too long', 'Lambatnya'),
        words('Thank you for helping', 'Terima kasih'),
      ],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text(
        'You arrive late to a meeting. What do you say?',
        'Kamu lewat ke mesyuarat. Apa yang kamu kata?',
      ),
      cue: { motifs: ['clock'] },
      options: [
        words('Sorry I am late', 'Maaf, saya lewat'),
        words('It does not matter', 'Tidak penting'),
      ],
      correctIndex: 0,
    },
    ask: text(
      'Think about respectful words. A teammate helps you finish a job. What do you say?',
      'Fikir kata-kata yang sopan. Rakan membantu kamu. Apa yang kamu kata?',
    ),
    think: text('Saying thank you shows respect.', 'Ucapan terima kasih menunjukkan rasa hormat.'),
    tap: text('So we choose: thank you for helping.', 'Jadi kita pilih: terima kasih.'),
  },
  'SEC-VOC-01': {
    watch: {
      prompt: text(
        'The list says 5 cups. You have 3. How many more?',
        'Senarai menyebut 5 cawan. Kamu ada 3. Berapa lagi?',
      ),
      cue: { motifs: ['cup', 'cup', 'cup'], sign: text('List: 5 cups', 'Senarai: 5 cawan') },
      options: [words('1 more', '1 lagi'), words('2 more', '2 lagi')],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text(
        'The list says 3 plates. You have 2. How many more?',
        'Senarai menyebut 3 pinggan. Kamu ada 2. Berapa lagi?',
      ),
      cue: { motifs: ['plate', 'plate'], sign: text('List: 3 plates', 'Senarai: 3 pinggan') },
      options: [words('1 more', '1 lagi'), words('3 more', '3 lagi')],
      correctIndex: 0,
    },
    ask: text(
      'Check the list. The list says 5 cups. You have 3. How many more?',
      'Semak senarai. Senarai menyebut 5 cawan. Kamu ada 3. Berapa lagi?',
    ),
    think: text(
      'Start at three. Four, five. We need two more cups.',
      'Mula dari tiga. Empat, lima. Kita perlu dua cawan lagi.',
    ),
    tap: text('So we choose 2 more.', 'Jadi kita pilih 2 lagi.'),
  },
  'SEC-LIFE-01': {
    watch: {
      prompt: text('Your shirt is dirty. Where does it go?', 'Baju kamu kotor. Letak di mana?'),
      cue: { motifs: ['shirt'] },
      options: [
        pic('bed', 'On the bed', 'Atas katil'),
        pic('laundry', 'In the laundry basket', 'Dalam bakul dobi'),
      ],
      correctIndex: 1,
    },
    tryIt: {
      prompt: text(
        'You finish eating. What do you do with your plate?',
        'Kamu habis makan. Apa yang kamu buat dengan pinggan?',
      ),
      cue: { motifs: ['plate'] },
      options: [
        pic('sponge', 'Wash it', 'Basuh'),
        pic('sofa', 'Leave it on the sofa', 'Tinggalkan di sofa'),
      ],
      correctIndex: 0,
    },
    ask: text(
      'Think about looking after your home. Your shirt is dirty. Where does it go?',
      'Fikir tentang menjaga rumah. Baju kamu kotor. Letak di mana?',
    ),
    think: text(
      'Dirty clothes wait in the laundry basket until wash day.',
      'Baju kotor diletakkan dalam bakul dobi sehingga dibasuh.',
    ),
    tap: text('So we choose the laundry basket.', 'Jadi kita pilih bakul dobi.'),
  },
};
