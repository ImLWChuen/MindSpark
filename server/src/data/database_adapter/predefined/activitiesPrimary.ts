import { buildProgressionActivity, type PredefinedActivitySpec } from './activitySpecBuilder.js';

export const PRIMARY_ACTIVITIES: PredefinedActivitySpec[] = [
  buildProgressionActivity({
    code: 'PRI-LIT-01',
    title: 'Phonics and Word Blends',
    description: 'Blend beginning consonant clusters and vowel sounds to build familiar words.',
    type: 'LITERACY',
    estimatedMinutes: 5,
    recommendedTier: 'PRIMARY',
    learningStage: 'PRIMARY',
    ageRange: '7-12',
    subject: 'Literacy',
    skillCategory: 'Phonics',
    learningObjectives: [
      'Blend initial consonant clusters like sh, ch, and st',
      'Decode CVC and CVCC words with audio support',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'pri-lit01-s1',
        promptText: 'Which word starts with the /sh/ sound like Ship?',
        simplifiedPromptText: 'Starts with SH?',
        promptAudioText: 'Which word starts with the sh sound?',
        promptVisual: 'SH',
        options: [
          { id: 'opt-shoe', label: 'Shoe', visualSymbol: '👟', audioText: 'Shoe' },
          { id: 'opt-tree', label: 'Tree', visualSymbol: '🌳', audioText: 'Tree' },
          { id: 'opt-cake', label: 'Cake', visualSymbol: '🍰', audioText: 'Cake' },
        ],
        correctOptionId: 'opt-shoe',
        hintText: 'Say Shoe gently: sh-oo.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'pri-lit01-d1',
        promptText: 'Choose the missing blend to spell the word for Chair: __AIR',
        simplifiedPromptText: 'Spell Chair: __AIR',
        promptAudioText: 'Choose the letters that start the word Chair.',
        promptVisual: '__AIR 🪑',
        options: [
          { id: 'opt-ch', label: 'CH', audioText: 'C H' },
          { id: 'opt-th', label: 'TH', audioText: 'T H' },
          { id: 'opt-bl', label: 'BL', audioText: 'B L' },
        ],
        correctOptionId: 'opt-ch',
        hintText: 'Chair begins with CH.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'pri-lit01-a1',
        promptText: 'Which word rhymes with TRAIN?',
        simplifiedPromptText: 'Rhymes with Train?',
        promptAudioText: 'Which word rhymes with Train?',
        promptVisual: '🚆 Train',
        options: [
          { id: 'opt-rain', label: 'Rain', visualSymbol: '🌧️', audioText: 'Rain' },
          { id: 'opt-bus', label: 'Bus', visualSymbol: '🚌', audioText: 'Bus' },
          { id: 'opt-book', label: 'Book', visualSymbol: '📘', audioText: 'Book' },
        ],
        correctOptionId: 'opt-rain',
        hintText: 'Both Train and Rain end with the same sound.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'pri-lit01-e1',
        promptText: 'Pick the word with a long vowel /oo/ sound.',
        simplifiedPromptText: 'Long OO sound?',
        promptAudioText: 'Pick the word that has the long oo sound like Moon.',
        promptVisual: '🌙 Moon',
        options: [
          { id: 'opt-spoon', label: 'Spoon', visualSymbol: '🥄', audioText: 'Spoon' },
          { id: 'opt-cat', label: 'Cat', visualSymbol: '🐱', audioText: 'Cat' },
          { id: 'opt-bed', label: 'Bed', visualSymbol: '🛏️', audioText: 'Bed' },
        ],
        correctOptionId: 'opt-spoon',
        hintText: 'Moon and Spoon sound alike.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'PRI-LIT-02',
    title: 'Short Story Comprehension',
    description: 'Read brief everyday paragraphs and answer clear who, where, and why questions.',
    type: 'LITERACY',
    estimatedMinutes: 6,
    recommendedTier: 'PRIMARY',
    learningStage: 'PRIMARY',
    ageRange: '7-12',
    subject: 'Literacy',
    skillCategory: 'Reading Comprehension',
    learningObjectives: [
      'Recall key details from short 2-sentence stories',
      'Identify simple cause-and-effect events in text',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'pri-lit02-s1',
        promptText:
          'Sara puts on her blue raincoat because rain is falling. What colour is her raincoat?',
        simplifiedPromptText: 'What colour is Sara coat?',
        promptAudioText:
          'Sara puts on her blue raincoat because rain is falling. What colour is her raincoat?',
        promptVisual: '🌧️ 🧥',
        options: [
          { id: 'opt-blue', label: 'Blue', colorHex: '#2563EB', audioText: 'Blue' },
          { id: 'opt-red', label: 'Red', colorHex: '#DC2626', audioText: 'Red' },
          { id: 'opt-green', label: 'Green', colorHex: '#16A34A', audioText: 'Green' },
        ],
        correctOptionId: 'opt-blue',
        hintText: 'Check the words before raincoat.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'pri-lit02-d1',
        promptText:
          'Amir brings his library card and two storybooks to the counter. Where is Amir?',
        simplifiedPromptText: 'Where is Amir?',
        promptAudioText:
          'Amir brings his library card and two storybooks to the counter. Where is Amir?',
        promptVisual: '📚',
        options: [
          { id: 'opt-library', label: 'At the library', audioText: 'At the library' },
          { id: 'opt-beach', label: 'At the beach', audioText: 'At the beach' },
          { id: 'opt-bakery', label: 'At a bakery', audioText: 'At a bakery' },
        ],
        correctOptionId: 'opt-library',
        hintText: 'Look for clues like library card and storybooks.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'pri-lit02-a1',
        promptText:
          'Mei placed the ice tray in the freezer before dinner. Why did she put it in the freezer?',
        simplifiedPromptText: 'Why use freezer?',
        promptAudioText:
          'Mei placed the ice tray in the freezer before dinner. Why did she put it in the freezer?',
        promptVisual: '🧊',
        options: [
          { id: 'opt-freeze', label: 'To make cold ice', audioText: 'To make cold ice' },
          { id: 'opt-bake', label: 'To bake bread', audioText: 'To bake bread' },
          { id: 'opt-wash', label: 'To wash plates', audioText: 'To wash plates' },
        ],
        correctOptionId: 'opt-freeze',
        hintText: 'A freezer makes water freeze into ice.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'pri-lit02-e1',
        promptText:
          'First Danial packed his water bottle. Next he tied his shoes. What did Danial do LAST?',
        simplifiedPromptText: 'What did Danial do last?',
        promptAudioText:
          'First Danial packed his water bottle. Next he tied his shoes. What did Danial do last?',
        promptVisual: '💧 → 👟',
        options: [
          { id: 'opt-shoes', label: 'Tied his shoes', audioText: 'Tied his shoes' },
          { id: 'opt-bottle', label: 'Packed his bottle', audioText: 'Packed his bottle' },
          { id: 'opt-ate', label: 'Ate breakfast', audioText: 'Ate breakfast' },
        ],
        correctOptionId: 'opt-shoes',
        hintText: 'Look at the word Next.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'PRI-LIT-03',
    title: 'Building Clear Sentences',
    description: 'Complete and order subject-verb-object sentences for everyday communication.',
    type: 'LITERACY',
    estimatedMinutes: 5,
    recommendedTier: 'PRIMARY',
    learningStage: 'PRIMARY',
    ageRange: '7-12',
    subject: 'Literacy',
    skillCategory: 'Sentence Construction',
    learningObjectives: [
      'Choose verbs and nouns that complete a meaningful sentence',
      'Arrange simple words in natural English word order',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'pri-lit03-s1',
        promptText: 'Complete the sentence: "The boy ___ an apple."',
        simplifiedPromptText: 'Boy ___ apple.',
        promptAudioText: 'Complete the sentence: The boy blank an apple.',
        promptVisual: '👦 ___ 🍎',
        options: [
          { id: 'opt-eats', label: 'eats', audioText: 'eats' },
          { id: 'opt-drives', label: 'drives', audioText: 'drives' },
          { id: 'opt-reads', label: 'reads', audioText: 'reads' },
        ],
        correctOptionId: 'opt-eats',
        hintText: 'We eat apples.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'pri-lit03-d1',
        promptText: 'Which sentence is written clearly in the right order?',
        simplifiedPromptText: 'Pick clear sentence.',
        promptAudioText: 'Which sentence is in the right order?',
        promptVisual: '🐶 ⚽',
        options: [
          {
            id: 'opt-right',
            label: 'The dog chases the ball.',
            audioText: 'The dog chases the ball.',
          },
          { id: 'opt-wrong1', label: 'Ball the dog chases.', audioText: 'Ball the dog chases.' },
          { id: 'opt-wrong2', label: 'Chases ball dog the.', audioText: 'Chases ball dog the.' },
        ],
        correctOptionId: 'opt-right',
        hintText: 'Start with who does the action: The dog.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'pri-lit03-a1',
        promptText: 'Choose the best describing word: "The soup is very ___, so let us wait."',
        simplifiedPromptText: 'Soup is very ___',
        promptAudioText: 'Choose the missing word: The soup is very blank, so let us wait.',
        promptVisual: '🥣 💨',
        options: [
          { id: 'opt-hot', label: 'hot', audioText: 'hot' },
          { id: 'opt-tall', label: 'tall', audioText: 'tall' },
          { id: 'opt-square', label: 'square', audioText: 'square' },
        ],
        correctOptionId: 'opt-hot',
        hintText: 'We wait for hot soup to cool down.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'pri-lit03-e1',
        promptText: 'Join the ideas cleanly: "I washed my plate ___ I put it on the rack."',
        simplifiedPromptText: 'Best joining word?',
        promptAudioText: 'I washed my plate blank I put it on the rack.',
        promptVisual: '🍽️ → 🗄️',
        options: [
          { id: 'opt-and', label: 'and then', audioText: 'and then' },
          { id: 'opt-because', label: 'because', audioText: 'because' },
          { id: 'opt-under', label: 'under', audioText: 'under' },
        ],
        correctOptionId: 'opt-and',
        hintText: 'One action follows the other: and then.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'PRI-NUM-01',
    title: 'Everyday Arithmetic Practice',
    description: 'Build confidence with single-digit and two-digit addition and subtraction.',
    type: 'NUMERACY',
    estimatedMinutes: 5,
    recommendedTier: 'PRIMARY',
    learningStage: 'PRIMARY',
    ageRange: '7-12',
    subject: 'Numeracy',
    skillCategory: 'Arithmetic',
    learningObjectives: [
      'Add two numbers using visual ten-frame thinking',
      'Subtract quantities accurately in daily word problems',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1509228468518-180dd4864904?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'pri-num01-s1',
        promptText: '6 + 3 = ?',
        simplifiedPromptText: '6 + 3 = ?',
        promptAudioText: 'What is six plus three?',
        promptVisual: '6 + 3',
        options: [
          { id: 'opt-8', label: '8', audioText: 'Eight' },
          { id: 'opt-9', label: '9', audioText: 'Nine' },
          { id: 'opt-10', label: '10', audioText: 'Ten' },
        ],
        correctOptionId: 'opt-9',
        hintText: 'Count up 3 from 6: 7, 8, 9.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'pri-num01-d1',
        promptText: '12 + 5 = ?',
        simplifiedPromptText: '12 + 5 = ?',
        promptAudioText: 'What is twelve plus five?',
        promptVisual: '12 + 5',
        options: [
          { id: 'opt-16', label: '16', audioText: 'Sixteen' },
          { id: 'opt-17', label: '17', audioText: 'Seventeen' },
          { id: 'opt-18', label: '18', audioText: 'Eighteen' },
        ],
        correctOptionId: 'opt-17',
        hintText: '2 + 5 equals 7, so 12 + 5 equals 17.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'pri-num01-a1',
        promptText: 'You have 15 stickers and give 4 to a friend. How many are left?',
        simplifiedPromptText: '15 - 4 = ?',
        promptAudioText: 'You have 15 stickers and give 4 away. How many are left?',
        promptVisual: '15 - 4',
        options: [
          { id: 'opt-10', label: '10', audioText: 'Ten' },
          { id: 'opt-11', label: '11', audioText: 'Eleven' },
          { id: 'opt-12', label: '12', audioText: 'Twelve' },
        ],
        correctOptionId: 'opt-11',
        hintText: '5 minus 4 is 1, leaving 11.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'pri-num01-e1',
        promptText: 'A box holds 3 rows of 4 pencils. How many pencils are in the box?',
        simplifiedPromptText: '3 groups of 4?',
        promptAudioText: 'A box holds 3 rows of 4 pencils. How many pencils altogether?',
        promptVisual: '✏️✏️✏️✏️  x 3',
        options: [
          { id: 'opt-10', label: '10', audioText: 'Ten' },
          { id: 'opt-12', label: '12', audioText: 'Twelve' },
          { id: 'opt-14', label: '14', audioText: 'Fourteen' },
        ],
        correctOptionId: 'opt-12',
        hintText: 'Count by fours: 4, 8, 12.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'PRI-NUM-02',
    title: 'Ringgit, Sen and Clock Reading',
    description:
      'Identify Malaysian Ringgit notes and coins and read everyday o-clock and half-hour times.',
    type: 'NUMERACY',
    estimatedMinutes: 5,
    recommendedTier: 'PRIMARY',
    learningStage: 'PRIMARY',
    ageRange: '7-12',
    subject: 'Numeracy',
    skillCategory: 'Money and Time',
    learningObjectives: [
      'Count simple Ringgit and Sen combinations',
      'Read hourly and half-hourly times on classroom clocks',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'pri-num02-s1',
        promptText: 'You have RM1 and RM1. How much money do you have?',
        simplifiedPromptText: 'RM1 + RM1 = ?',
        promptAudioText: 'You have RM1 and RM1. How much money is that?',
        promptVisual: '💵 RM1 + 💵 RM1',
        options: [
          { id: 'opt-rm2', label: 'RM2', audioText: 'Two Ringgit' },
          { id: 'opt-rm5', label: 'RM5', audioText: 'Five Ringgit' },
          { id: 'opt-rm10', label: 'RM10', audioText: 'Ten Ringgit' },
        ],
        correctOptionId: 'opt-rm2',
        hintText: '1 plus 1 equals 2 Ringgit.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'pri-num02-d1',
        promptText: 'Two 50 sen coins make how much money?',
        simplifiedPromptText: '50 sen + 50 sen?',
        promptAudioText: 'Two 50 sen coins make how much money?',
        promptVisual: '🪙 50 sen + 🪙 50 sen',
        options: [
          { id: 'opt-rm1', label: 'RM1.00', audioText: 'One Ringgit' },
          { id: 'opt-50s', label: 'RM0.50', audioText: 'Fifty sen' },
          { id: 'opt-rm2', label: 'RM2.00', audioText: 'Two Ringgit' },
        ],
        correctOptionId: 'opt-rm1',
        hintText: '100 sen equals RM1.00.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'pri-num02-a1',
        promptText: 'A bun costs RM3. You pay with RM5. What is your change?',
        simplifiedPromptText: 'Change from RM5?',
        promptAudioText: 'A bun costs 3 Ringgit. You pay with 5 Ringgit. What is your change?',
        promptVisual: 'RM5 - RM3',
        options: [
          { id: 'opt-rm1', label: 'RM1', audioText: 'One Ringgit' },
          { id: 'opt-rm2', label: 'RM2', audioText: 'Two Ringgit' },
          { id: 'opt-rm3', label: 'RM3', audioText: 'Three Ringgit' },
        ],
        correctOptionId: 'opt-rm2',
        hintText: '5 minus 3 is 2.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'pri-num02-e1',
        promptText: 'Recess starts at 10:00 and lasts 30 minutes. What time does recess end?',
        simplifiedPromptText: '10:00 + 30 min?',
        promptAudioText: 'Recess starts at 10 o clock and lasts 30 minutes. When does recess end?',
        promptVisual: '🕙 10:00 + 30m',
        options: [
          { id: 'opt-1030', label: '10:30', audioText: 'Ten thirty' },
          { id: 'opt-1100', label: '11:00', audioText: 'Eleven o clock' },
          { id: 'opt-0930', label: '9:30', audioText: 'Nine thirty' },
        ],
        correctOptionId: 'opt-1030',
        hintText: '30 minutes after 10:00 is 10:30.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'PRI-NUM-03',
    title: 'Length, Mass and Volume',
    description: 'Compare heavier vs lighter, longer vs shorter, and match cm, kg, and ml units.',
    type: 'NUMERACY',
    estimatedMinutes: 5,
    recommendedTier: 'PRIMARY',
    learningStage: 'PRIMARY',
    ageRange: '7-12',
    subject: 'Numeracy',
    skillCategory: 'Measurement',
    learningObjectives: [
      'Compare objects by length and mass',
      'Select standard units like cm, kg, and ml',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1589998059171-988d887df646?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'pri-num03-s1',
        promptText: 'Which object is HEAVIER?',
        simplifiedPromptText: 'Which is heavier?',
        promptAudioText: 'Which object is heavier, a watermelon or a feather?',
        promptVisual: '🍉 vs 🪶',
        options: [
          { id: 'opt-melon', label: 'Watermelon', visualSymbol: '🍉', audioText: 'Watermelon' },
          { id: 'opt-feather', label: 'Feather', visualSymbol: '🪶', audioText: 'Feather' },
        ],
        correctOptionId: 'opt-melon',
        hintText: 'A watermelon weighs much more than a light feather.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'pri-num03-d1',
        promptText: 'Which length is longer?',
        simplifiedPromptText: 'Which is longer?',
        promptAudioText: 'Which length is longer, 10 cm or 25 cm?',
        promptVisual: '📏 10 cm  or  25 cm',
        options: [
          { id: 'opt-25', label: '25 cm', audioText: 'Twenty five centimetres' },
          { id: 'opt-10', label: '10 cm', audioText: 'Ten centimetres' },
        ],
        correctOptionId: 'opt-25',
        hintText: '25 is bigger than 10.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'pri-num03-a1',
        promptText: 'We measure drinking water in a bottle using which unit?',
        simplifiedPromptText: 'Unit for water?',
        promptAudioText: 'Which unit measures liquid in a water bottle?',
        promptVisual: '🧴 💧',
        options: [
          { id: 'opt-ml', label: 'Millilitres (ml)', audioText: 'Millilitres' },
          { id: 'opt-cm', label: 'Centimetres (cm)', audioText: 'Centimetres' },
          { id: 'opt-min', label: 'Minutes (min)', audioText: 'Minutes' },
        ],
        correctOptionId: 'opt-ml',
        hintText: 'Liquids are measured in millilitres or litres.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'pri-num03-e1',
        promptText: 'A ribbon is 40 cm long. You cut off 15 cm. How much ribbon remains?',
        simplifiedPromptText: '40 cm - 15 cm?',
        promptAudioText:
          'A ribbon is 40 centimetres long. You cut off 15 centimetres. How much is left?',
        promptVisual: '🎀 40 cm - 15 cm',
        options: [
          { id: 'opt-25', label: '25 cm', audioText: 'Twenty five centimetres' },
          { id: 'opt-30', label: '30 cm', audioText: 'Thirty centimetres' },
          { id: 'opt-35', label: '35 cm', audioText: 'Thirty five centimetres' },
        ],
        correctOptionId: 'opt-25',
        hintText: '40 minus 10 is 30, minus 5 is 25 cm.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'PRI-EF-01',
    title: 'Multi-Step Classroom Directions',
    description: 'Follow clear 2-step and 3-step school instructions in the right sequence.',
    type: 'VISUAL_MATCHING',
    estimatedMinutes: 5,
    recommendedTier: 'PRIMARY',
    learningStage: 'PRIMARY',
    ageRange: '7-12',
    subject: 'Executive Function',
    skillCategory: 'Multi-Step Instructions',
    learningObjectives: [
      'Hold two or three action steps in working memory',
      'Identify the correct order for classroom routines',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1503676382389-4809596d5290?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'pri-ef01-s1',
        promptText:
          'Step 1: Open your notebook. Step 2: Pick up your pencil. What do you do SECOND?',
        simplifiedPromptText: 'Do Step 2?',
        promptAudioText:
          'Step 1: Open your notebook. Step 2: Pick up your pencil. What do you do second?',
        promptVisual: '1. 📓  2. ✏️',
        options: [
          {
            id: 'opt-pencil',
            label: 'Pick up pencil',
            visualSymbol: '✏️',
            audioText: 'Pick up pencil',
          },
          {
            id: 'opt-notebook',
            label: 'Open notebook',
            visualSymbol: '📓',
            audioText: 'Open notebook',
          },
        ],
        correctOptionId: 'opt-pencil',
        hintText: 'Check Step 2.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'pri-ef01-d1',
        promptText:
          'Listen carefully: "Close your laptop, then place your headphones on the desk." Which comes FIRST?',
        simplifiedPromptText: 'What comes FIRST?',
        promptAudioText:
          'Close your laptop, then place your headphones on the desk. What comes first?',
        promptVisual: '💻 → 🎧',
        options: [
          {
            id: 'opt-laptop',
            label: 'Close laptop',
            visualSymbol: '💻',
            audioText: 'Close laptop',
          },
          {
            id: 'opt-phones',
            label: 'Place headphones',
            visualSymbol: '🎧',
            audioText: 'Place headphones',
          },
          {
            id: 'opt-stand',
            label: 'Line up outside',
            visualSymbol: '🚪',
            audioText: 'Line up outside',
          },
        ],
        correctOptionId: 'opt-laptop',
        hintText: 'Close your laptop happens before placing headphones.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'pri-ef01-a1',
        promptText:
          'After painting: 1) Rinse brush, 2) Wipe table, 3) Wash hands. Which order is right?',
        simplifiedPromptText: 'Right cleanup order?',
        promptAudioText:
          'After painting, rinse brush, wipe table, then wash hands. Pick the matching order.',
        promptVisual: '🖌️ → 🧽 → 🧼',
        options: [
          { id: 'opt-order1', label: 'Brush, Table, Hands', audioText: 'Brush, Table, Hands' },
          { id: 'opt-order2', label: 'Hands, Table, Brush', audioText: 'Hands, Table, Brush' },
          { id: 'opt-order3', label: 'Table, Hands, Brush', audioText: 'Table, Hands, Brush' },
        ],
        correctOptionId: 'opt-order1',
        hintText: 'Match steps 1, 2, and 3 from left to right.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'pri-ef01-e1',
        promptText:
          'Teacher says: "Put red markers in the box, leave blue markers on your desk." Which stays on the desk?',
        simplifiedPromptText: 'Stays on desk?',
        promptAudioText:
          'Put red markers in the box, leave blue markers on your desk. Which stays on the desk?',
        promptVisual: '🖍️',
        options: [
          { id: 'opt-blue', label: 'Blue markers', colorHex: '#2563EB', audioText: 'Blue markers' },
          { id: 'opt-red', label: 'Red markers', colorHex: '#DC2626', audioText: 'Red markers' },
          { id: 'opt-box', label: 'Cardboard box', audioText: 'Cardboard box' },
        ],
        correctOptionId: 'opt-blue',
        hintText: 'Red goes inside the box, blue stays on the desk.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'PRI-SEL-01',
    title: 'Working Out Classroom Choices',
    description: 'Practice flexible problem solving for sharing, waiting, and asking politely.',
    type: 'VISUAL_MATCHING',
    estimatedMinutes: 5,
    recommendedTier: 'PRIMARY',
    learningStage: 'PRIMARY',
    ageRange: '7-12',
    subject: 'Social and Emotional',
    skillCategory: 'Social Problem Solving',
    learningObjectives: [
      'Choose calm, respectful responses during peer challenges',
      'Identify practical classroom compromises',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'pri-sel01-s1',
        promptText: 'You and a classmate both want the same red crayon. What is a helpful choice?',
        simplifiedPromptText: 'Share a crayon?',
        promptAudioText: 'You and a classmate both want the same crayon. What is a helpful choice?',
        promptVisual: '🖍️ 🤝',
        options: [
          {
            id: 'opt-turns',
            label: 'Take turns with a timer',
            audioText: 'Take turns with a timer',
          },
          { id: 'opt-hide', label: 'Hide the crayon', audioText: 'Hide the crayon' },
        ],
        correctOptionId: 'opt-turns',
        hintText: 'Taking turns helps both people finish their art.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'pri-sel01-d1',
        promptText:
          'Your classmate is speaking near you while you are reading. What can you say politely?',
        simplifiedPromptText: 'Ask politely?',
        promptAudioText:
          'Your classmate is talking nearby while you read. What can you say politely?',
        promptVisual: '📖',
        options: [
          {
            id: 'opt-polite',
            label: 'Could you speak softly please?',
            audioText: 'Could you speak softly please?',
          },
          { id: 'opt-yell', label: 'Be quiet right now!', audioText: 'Be quiet right now' },
          { id: 'opt-throw', label: 'Close their book', audioText: 'Close their book' },
        ],
        correctOptionId: 'opt-polite',
        hintText: 'Using please keeps everyone comfortable.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'pri-sel01-a1',
        promptText:
          'The art table plan changed from painting to clay today. How can you stay ready?',
        simplifiedPromptText: 'Plan changed?',
        promptAudioText:
          'The activity changed from painting to clay today. What helps you adjust calmly?',
        promptVisual: '🏺',
        options: [
          {
            id: 'opt-ask',
            label: 'Ask teacher to show the new schedule',
            audioText: 'Ask teacher to show the new schedule',
          },
          {
            id: 'opt-refuse',
            label: 'Sweep supplies off table',
            audioText: 'Sweep supplies off table',
          },
          { id: 'opt-leave', label: 'Run out of the room', audioText: 'Run out of the room' },
        ],
        correctOptionId: 'opt-ask',
        hintText: 'Seeing the updated visual schedule makes changes clearer.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'pri-sel01-e1',
        promptText:
          'You finish your worksheet early while classmates are still working. What works best?',
        simplifiedPromptText: 'Finished early?',
        promptAudioText:
          'You finish your worksheet early while others still work. What is a good choice?',
        promptVisual: '✅',
        options: [
          {
            id: 'opt-quiet',
            label: 'Choose a quiet activity or book',
            audioText: 'Choose a quiet activity or book',
          },
          {
            id: 'opt-rush',
            label: 'Tell others to hurry up',
            audioText: 'Tell others to hurry up',
          },
          {
            id: 'opt-clap',
            label: 'Clap loudly at your desk',
            audioText: 'Clap loudly at your desk',
          },
        ],
        correctOptionId: 'opt-quiet',
        hintText: 'A quiet choice lets classmates concentrate.',
        maxRetries: 2,
      },
    ],
  }),
];
