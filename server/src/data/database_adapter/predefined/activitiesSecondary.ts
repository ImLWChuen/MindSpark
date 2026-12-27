import { buildProgressionActivity, type PredefinedActivitySpec } from './activitySpecBuilder.js';

export const SECONDARY_ACTIVITIES: PredefinedActivitySpec[] = [
  buildProgressionActivity({
    code: 'SEC-LIT-01',
    title: 'Reading Forms, Signs and Labels',
    description:
      'Interpret real-world forms, medicine dosage labels, and safety notices accurately.',
    type: 'LITERACY',
    estimatedMinutes: 7,
    recommendedTier: 'TEEN',
    learningStage: 'SECONDARY',
    ageRange: '13-17',
    subject: 'Literacy',
    skillCategory: 'Functional Reading',
    learningObjectives: [
      'Locate essential fields on registration and clinic forms',
      'Read storage and dosage warnings on everyday labels',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1450101499163-c8848c66ca85?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'sec-lit01-s1',
        promptText: 'A door sign reads "STAFF ONLY". What does this notice mean?',
        simplifiedPromptText: 'STAFF ONLY means?',
        promptAudioText: 'A door sign reads Staff Only. What does this notice mean?',
        promptVisual: 'STAFF ONLY',
        options: [
          {
            id: 'opt-staff',
            label: 'Only staff members may enter this room',
            audioText: 'Only staff members may enter',
          },
          {
            id: 'opt-exit',
            label: 'Everyone must wait inside',
            audioText: 'Everyone must wait inside',
          },
          {
            id: 'opt-shop',
            label: 'This is the checkout counter',
            audioText: 'This is the checkout counter',
          },
        ],
        correctOptionId: 'opt-staff',
        hintText: 'Staff means workers at the centre or shop.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'sec-lit01-d1',
        promptText:
          'A juice carton label says "Best before: 18 Nov 2026. Refrigerate after opening." Where should it go once opened?',
        simplifiedPromptText: 'After opening juice?',
        promptAudioText:
          'The label says Refrigerate after opening. Where should the open carton go?',
        promptVisual: 'Refrigerate after opening',
        options: [
          {
            id: 'opt-fridge',
            label: 'Inside the refrigerator',
            audioText: 'Inside the refrigerator',
          },
          { id: 'opt-sun', label: 'Near a sunny window', audioText: 'Near a sunny window' },
          { id: 'opt-bag', label: 'Inside a backpack overnight', audioText: 'Inside a backpack' },
        ],
        correctOptionId: 'opt-fridge',
        hintText: 'Refrigerate means keep cold in the fridge.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'sec-lit01-a1',
        promptText:
          'A club form shows: "Emergency Contact Number". Whose phone number should be written here?',
        simplifiedPromptText: 'Emergency Contact?',
        promptAudioText: 'Whose phone number belongs in the Emergency Contact field?',
        promptVisual: 'Emergency Contact: ________',
        options: [
          {
            id: 'opt-guardian',
            label: 'A parent or trusted guardian phone number',
            audioText: 'A parent or trusted guardian phone number',
          },
          {
            id: 'opt-stranger',
            label: 'Any random phone number',
            audioText: 'Any random phone number',
          },
          { id: 'opt-birth', label: 'Your birth year', audioText: 'Your birth year' },
        ],
        correctOptionId: 'opt-guardian',
        hintText: 'An emergency contact is the person staff call if help is needed.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'sec-lit01-e1',
        promptText:
          'A medicine box states "Take 1 tablet twice daily after meals." How many tablets total in one day?',
        simplifiedPromptText: '1 tablet twice daily?',
        promptAudioText:
          'Take 1 tablet twice daily after meals. How many tablets total in one day?',
        promptVisual: '1 tablet x 2 daily (after meals)',
        options: [
          { id: 'opt-2', label: '2 tablets (after breakfast and dinner)', audioText: '2 tablets' },
          { id: 'opt-4', label: '4 tablets before bed', audioText: '4 tablets' },
          { id: 'opt-1', label: '1 tablet weekly', audioText: '1 tablet weekly' },
        ],
        correctOptionId: 'opt-2',
        hintText: 'Twice daily means two times a day: 1 + 1 = 2.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'SEC-NUM-01',
    title: 'Personal Budgeting and Receipts',
    description: 'Plan weekly spending limits, check receipt totals, and calculate change in MYR.',
    type: 'NUMERACY',
    estimatedMinutes: 7,
    recommendedTier: 'TEEN',
    learningStage: 'SECONDARY',
    ageRange: '13-17',
    subject: 'Numeracy',
    skillCategory: 'Budgeting',
    learningObjectives: [
      'Compare item prices against a personal budget',
      'Check shopping totals and expected change accurately',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'sec-num01-s1',
        promptText: 'Your weekly pocket allowance is RM20. Lunch costs RM7. How much remains?',
        simplifiedPromptText: 'RM20 - RM7 = ?',
        promptAudioText: 'Your allowance is RM20 and lunch costs RM7. How much remains?',
        promptVisual: 'RM20 - RM7',
        options: [
          { id: 'opt-13', label: 'RM13', audioText: 'Thirteen Ringgit' },
          { id: 'opt-12', label: 'RM12', audioText: 'Twelve Ringgit' },
          { id: 'opt-14', label: 'RM14', audioText: 'Fourteen Ringgit' },
        ],
        correctOptionId: 'opt-13',
        hintText: '20 minus 7 equals 13.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'sec-num01-d1',
        promptText: 'A receipt lists Notebook RM6.50 and Pen RM2.50. What is the total bill?',
        simplifiedPromptText: 'RM6.50 + RM2.50?',
        promptAudioText: 'Notebook costs RM6.50 and Pen costs RM2.50. What is the total?',
        promptVisual: 'RM6.50 + RM2.50',
        options: [
          { id: 'opt-9', label: 'RM9.00', audioText: 'Nine Ringgit' },
          { id: 'opt-8', label: 'RM8.00', audioText: 'Eight Ringgit' },
          { id: 'opt-950', label: 'RM9.50', audioText: 'Nine Ringgit fifty sen' },
        ],
        correctOptionId: 'opt-9',
        hintText: '50 sen + 50 sen = RM1, plus RM6 + RM2 = RM9.00.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'sec-num01-a1',
        promptText:
          'You have RM15 for transport and snack. Bus fare is RM4 each way (return). How much stays for food?',
        simplifiedPromptText: 'RM15 - RM8 return fare?',
        promptAudioText: 'You have RM15. Return bus fare is RM4 each way. How much stays for food?',
        promptVisual: 'RM15 - (RM4 + RM4)',
        options: [
          { id: 'opt-7', label: 'RM7', audioText: 'Seven Ringgit' },
          { id: 'opt-11', label: 'RM11', audioText: 'Eleven Ringgit' },
          { id: 'opt-5', label: 'RM5', audioText: 'Five Ringgit' },
        ],
        correctOptionId: 'opt-7',
        hintText: 'Two trips at RM4 each cost RM8. RM15 minus RM8 = RM7.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'sec-num01-e1',
        promptText: 'A RM40 headphone set is 10% off today. How much do you pay after discount?',
        simplifiedPromptText: 'RM40 minus 10%?',
        promptAudioText: 'Headphones cost RM40 with 10 percent off. What is the sale price?',
        promptVisual: 'RM40 - 10%',
        options: [
          { id: 'opt-36', label: 'RM36.00', audioText: 'Thirty six Ringgit' },
          { id: 'opt-30', label: 'RM30.00', audioText: 'Thirty Ringgit' },
          { id: 'opt-38', label: 'RM38.00', audioText: 'Thirty eight Ringgit' },
        ],
        correctOptionId: 'opt-36',
        hintText: '10% of 40 is RM4. RM40 minus RM4 = RM36.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'SEC-EF-01',
    title: 'Planning Daily Schedules and Deadlines',
    description: 'Calculate travel buffers, block study time, and prioritise tasks cleanly.',
    type: 'NUMERACY',
    estimatedMinutes: 7,
    recommendedTier: 'TEEN',
    learningStage: 'SECONDARY',
    ageRange: '13-17',
    subject: 'Executive Function',
    skillCategory: 'Time Management',
    learningObjectives: [
      'Work backward from an appointment time including travel',
      'Distinguish urgent deadlines from flexible tasks',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'sec-ef01-s1',
        promptText: 'Your session starts at 09:00 and lasts 45 minutes. When will it finish?',
        simplifiedPromptText: '09:00 + 45 min?',
        promptAudioText: 'Your session starts at 9:00 and lasts 45 minutes. When will it finish?',
        promptVisual: '09:00 + 45m',
        options: [
          { id: 'opt-0945', label: '09:45', audioText: 'Nine forty five' },
          { id: 'opt-0930', label: '09:30', audioText: 'Nine thirty' },
          { id: 'opt-1000', label: '10:00', audioText: 'Ten o clock' },
        ],
        correctOptionId: 'opt-0945',
        hintText: 'Add 45 minutes past 09:00.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'sec-ef01-d1',
        promptText:
          'An appointment is at 14:00. The bus ride takes 30 minutes. What is the latest bus departure to arrive early?',
        simplifiedPromptText: 'Leave before 14:00?',
        promptAudioText:
          'An appointment is at 2 PM and the bus takes 30 minutes. Leave at what time at the latest?',
        promptVisual: 'Target 14:00 (- 30m travel)',
        options: [
          {
            id: 'opt-1315',
            label: '13:15 (includes 15-min buffer)',
            audioText: '13:15 with a 15 minute buffer',
          },
          { id: 'opt-1350', label: '13:50', audioText: '13:50' },
          { id: 'opt-1410', label: '14:10', audioText: '14:10' },
        ],
        correctOptionId: 'opt-1315',
        hintText: 'Leave before 13:30 so you are not late.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'sec-ef01-a1',
        promptText:
          'Task A is due tomorrow morning. Task B is a weekend hobby project. Which should be finished first tonight?',
        simplifiedPromptText: 'Finish which first?',
        promptAudioText:
          'Task A is due tomorrow morning and Task B is for the weekend. Which goes first?',
        promptVisual: 'A: Due Tomorrow  |  B: Weekend',
        options: [
          { id: 'opt-a', label: 'Task A (urgent deadline)', audioText: 'Task A' },
          { id: 'opt-b', label: 'Task B (weekend)', audioText: 'Task B' },
        ],
        correctOptionId: 'opt-a',
        hintText: 'Prioritise deadlines coming up soonest.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'sec-ef01-e1',
        promptText:
          'You need 20 mins to pack lunch and 25 mins to walk to class for 08:00. By what time must you start packing?',
        simplifiedPromptText: 'Backtrack 45 min?',
        promptAudioText:
          'You need 20 minutes to pack and 25 minutes to walk for 08:00 class. Start by when?',
        promptVisual: '08:00 - 45m',
        options: [
          { id: 'opt-0715', label: '07:15', audioText: 'Seven fifteen' },
          { id: 'opt-0740', label: '07:40', audioText: 'Seven forty' },
          { id: 'opt-0745', label: '07:45', audioText: 'Seven forty five' },
        ],
        correctOptionId: 'opt-0715',
        hintText: '20 + 25 = 45 minutes before 08:00 is 07:15.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'SEC-COM-01',
    title: 'Navigating Community Spaces and Transit',
    description: 'Read bus timetables, station signs, and polite customer service steps.',
    type: 'VISUAL_MATCHING',
    estimatedMinutes: 6,
    recommendedTier: 'TEEN',
    learningStage: 'SECONDARY',
    ageRange: '13-17',
    subject: 'Life Skills',
    skillCategory: 'Community Navigation',
    learningObjectives: [
      'Read platform numbers and arrival times from transit boards',
      'Identify safe steps when missing a stop or needing directions',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'sec-com01-s1',
        promptText:
          'A crosswalk pedestrian signal shows a steady green walking icon. What does it mean?',
        simplifiedPromptText: 'Green pedestrian light?',
        promptAudioText: 'The pedestrian light shows green. What does it mean?',
        promptVisual: '🚶 Green Signal',
        options: [
          {
            id: 'opt-cross',
            label: 'Look both ways, then cross safely',
            audioText: 'Look both ways and cross safely',
          },
          { id: 'opt-stop', label: 'Stop and wait on the pavement', audioText: 'Stop and wait' },
        ],
        correctOptionId: 'opt-cross',
        hintText: 'Check traffic first even when the walking light is green.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'sec-com01-d1',
        promptText:
          'Board shows: "Rapid Bus T601 - Komtar - Platform 3 - 5 min". Where should you wait?',
        simplifiedPromptText: 'Which platform?',
        promptAudioText: 'Bus T601 to Komtar departs from Platform 3. Where should you wait?',
        promptVisual: 'T601 Komtar | Platform 3',
        options: [
          { id: 'opt-p3', label: 'Platform 3', audioText: 'Platform three' },
          { id: 'opt-p1', label: 'Platform 1', audioText: 'Platform one' },
          { id: 'opt-p5', label: 'Platform 5', audioText: 'Platform five' },
        ],
        correctOptionId: 'opt-p3',
        hintText: 'Check the platform number listed next to your bus.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'sec-com01-a1',
        promptText:
          'You accidentally stay on the bus one stop past your destination. What is the safest next step?',
        simplifiedPromptText: 'Missed bus stop?',
        promptAudioText: 'You rode one stop past your destination. What is the safest action?',
        promptVisual: '🚌 Missed Stop',
        options: [
          {
            id: 'opt-next',
            label: 'Exit calmly at the next stop and check the return route or call guardian',
            audioText: 'Exit at next stop calmly and check return route',
          },
          {
            id: 'opt-panic',
            label: 'Open doors while moving',
            audioText: 'Open doors while moving',
          },
          {
            id: 'opt-walk-road',
            label: 'Walk on the vehicle highway lane',
            audioText: 'Walk on highway lane',
          },
        ],
        correctOptionId: 'opt-next',
        hintText: 'Wait for a full stop, stay on footpaths, and orient from landmarks.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'sec-com01-e1',
        promptText:
          'At a clinic counter, you need to check in for a 10:30 appointment. What details help the receptionist fastest?',
        simplifiedPromptText: 'Checking in politely?',
        promptAudioText: 'What details help the clinic receptionist check you in?',
        promptVisual: '🏥 Check-in Counter',
        options: [
          {
            id: 'opt-info',
            label: 'Full name, appointment time, and IC or card',
            audioText: 'Full name, appointment time, and ID card',
          },
          { id: 'opt-fav', label: 'Favourite colour only', audioText: 'Favourite colour' },
          {
            id: 'opt-quiet',
            label: 'Sit down without telling anyone',
            audioText: 'Sit down without checking in',
          },
        ],
        correctOptionId: 'opt-info',
        hintText: 'Giving your name and appointment time lets staff find your record.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'SEC-DIG-01',
    title: 'Safe Online Messaging and Privacy',
    description:
      'Spot suspicious links, protect personal information, and communicate safely online.',
    type: 'LITERACY',
    estimatedMinutes: 6,
    recommendedTier: 'TEEN',
    learningStage: 'SECONDARY',
    ageRange: '13-17',
    subject: 'Digital Literacy',
    skillCategory: 'Digital Safety',
    learningObjectives: [
      'Identify private details that should never be shared publicly',
      'Recognise phishing messages and verify with a trusted adult',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'sec-dig01-s1',
        promptText:
          'Someone you do not know online asks for your home address. What should you do?',
        simplifiedPromptText: 'Stranger asks address?',
        promptAudioText:
          'Someone you do not know asks for your home address online. What should you do?',
        promptVisual: '🔒',
        options: [
          {
            id: 'opt-no',
            label: 'Do not reply and tell a parent or teacher',
            audioText: 'Do not reply and tell a trusted adult',
          },
          { id: 'opt-send', label: 'Send your house number', audioText: 'Send your house number' },
        ],
        correctOptionId: 'opt-no',
        hintText: 'Home addresses are private information.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'sec-dig01-d1',
        promptText: 'Which detail is SAFE to share in a school hobby club chat?',
        simplifiedPromptText: 'Safe to share?',
        promptAudioText: 'Which detail is safe to share in a school club chat?',
        promptVisual: '💬 School Club',
        options: [
          {
            id: 'opt-hobby',
            label: 'Your favourite book or art drawing',
            audioText: 'Your favourite book or art drawing',
          },
          { id: 'opt-pass', label: 'Your school login password', audioText: 'Your login password' },
          { id: 'opt-ic', label: 'A photo of your IC card', audioText: 'Your ID card photo' },
        ],
        correctOptionId: 'opt-hobby',
        hintText: 'Hobbies are safe topics, passwords and IDs stay private.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'sec-dig01-a1',
        promptText:
          'You receive a message: "You won a free phone! Click this unknown link and enter your bank PIN." What is this?',
        simplifiedPromptText: 'Click unknown link?',
        promptAudioText:
          'An unknown message offers a free prize if you enter a PIN. What should you do?',
        promptVisual: '⚠️ Unknown Link',
        options: [
          {
            id: 'opt-scam',
            label: 'A phishing scam. Close it without clicking the link.',
            audioText: 'A scam. Close without clicking.',
          },
          { id: 'opt-pin', label: 'Enter the PIN quickly', audioText: 'Enter the PIN' },
          {
            id: 'opt-forward',
            label: 'Forward the link to friends',
            audioText: 'Forward to friends',
          },
        ],
        correctOptionId: 'opt-scam',
        hintText: 'Real services never ask for PINs through random links.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'sec-dig01-e1',
        promptText: 'Which password gives the strongest protection for a teen learning account?',
        simplifiedPromptText: 'Strongest password?',
        promptAudioText: 'Which password offers the strongest protection?',
        promptVisual: '🔐',
        options: [
          {
            id: 'opt-strong',
            label: 'A unique 12+ character passphrase not used anywhere else',
            audioText: 'A unique long passphrase',
          },
          { id: 'opt-1234', label: '123456', audioText: '123456' },
          {
            id: 'opt-name',
            label: 'Your first name and birth year',
            audioText: 'Your name and birth year',
          },
        ],
        correctOptionId: 'opt-strong',
        hintText: 'Long unique phrases are much harder to guess.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'SEC-SEL-01',
    title: 'Respectful Workplace and Peer Talk',
    description:
      'Practice constructive communication, active listening, and setting calm boundaries.',
    type: 'VISUAL_MATCHING',
    estimatedMinutes: 6,
    recommendedTier: 'TEEN',
    learningStage: 'SECONDARY',
    ageRange: '13-17',
    subject: 'Social and Emotional',
    skillCategory: 'Social Communication',
    learningObjectives: [
      'Use calm I-statements during group disagreements',
      'Ask clarifying questions when team instructions feel unclear',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'sec-sel01-s1',
        promptText:
          'You missed one part of what your project partner explained. What is a confident response?',
        simplifiedPromptText: 'Missed an instruction?',
        promptAudioText: 'You missed part of what a partner explained. What is a helpful response?',
        promptVisual: '🗣️',
        options: [
          {
            id: 'opt-clarify',
            label: 'Could you repeat the second step for me?',
            audioText: 'Could you repeat the second step?',
          },
          {
            id: 'opt-guess',
            label: 'Guess silently and hope it works',
            audioText: 'Guess silently',
          },
        ],
        correctOptionId: 'opt-clarify',
        hintText: 'Asking for clarification saves time and prevents mistakes.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'sec-sel01-d1',
        promptText:
          'A teammate interrupts while you are sharing an idea. Which boundary sounds calm and respectful?',
        simplifiedPromptText: 'Respond calmly?',
        promptAudioText: 'A teammate interrupts your turn. Which reply sets a calm boundary?',
        promptVisual: '🤝',
        options: [
          {
            id: 'opt-finish',
            label: 'Hold on please, let me finish this point first.',
            audioText: 'Let me finish this point first please.',
          },
          {
            id: 'opt-walk',
            label: 'Refuse to speak for the rest of the day',
            audioText: 'Refuse to speak',
          },
          { id: 'opt-shout', label: 'Shout louder over them', audioText: 'Shout louder' },
        ],
        correctOptionId: 'opt-finish',
        hintText: 'A firm, polite request keeps the discussion respectful.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'sec-sel01-a1',
        promptText:
          'Feedback note says: "Good layout, please make the font larger for readability." How should you react?',
        simplifiedPromptText: 'Handle feedback?',
        promptAudioText: 'How should you respond to helpful feedback asking for larger font?',
        promptVisual: '📝 Feedback',
        options: [
          {
            id: 'opt-adjust',
            label: 'Thank them and adjust the font size cleanly',
            audioText: 'Thank them and adjust the font size',
          },
          {
            id: 'opt-delete',
            label: 'Delete the whole project',
            audioText: 'Delete the whole project',
          },
          { id: 'opt-ignore', label: 'Leave tiny unreadable text', audioText: 'Ignore it' },
        ],
        correctOptionId: 'opt-adjust',
        hintText: 'Constructive feedback helps improve the final work.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'sec-sel01-e1',
        promptText:
          'Notice shows: "Group meeting starts in 5 mins, feeling overwhelmed by noise." Best self-advocacy step?',
        simplifiedPromptText: 'Self-advocacy step?',
        promptAudioText:
          'If noise feels overwhelming before a meeting, what is a smart self-advocacy step?',
        promptVisual: '🎧 Break Check',
        options: [
          {
            id: 'opt-advocate',
            label: 'Ask for written agenda notes or a quiet seat corner',
            audioText: 'Ask for written notes or a quiet seat corner',
          },
          {
            id: 'opt-skip',
            label: 'Disappear without letting anyone know',
            audioText: 'Disappear without notice',
          },
          {
            id: 'opt-mask',
            label: 'Pretend nothing is wrong until overwhelmed',
            audioText: 'Ignore discomfort completely',
          },
        ],
        correctOptionId: 'opt-advocate',
        hintText: 'Requesting clear written accommodations supports focus.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'SEC-VOC-01',
    title: 'Workplace and Vocational Checklists',
    description: 'Check stock counts, sort orders, and complete step-by-step workshop tasks.',
    type: 'NUMERACY',
    estimatedMinutes: 7,
    recommendedTier: 'TEEN',
    learningStage: 'SECONDARY',
    ageRange: '13-17',
    subject: 'Vocational',
    skillCategory: 'Vocational Tasks',
    learningObjectives: [
      'Verify stock quantities against an order slip',
      'Apply hygiene and safety sequences in workshop or cafe prep',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1556740758-90de374c12ad?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'sec-voc01-s1',
        promptText:
          'An order slip calls for 6 paper bags. You counted 4 on the tray. How many more are needed?',
        simplifiedPromptText: 'Need 6, have 4. More?',
        promptAudioText: 'Order calls for 6 paper bags and you have 4. How many more are needed?',
        promptVisual: 'Order: 6  |  Tray: 4',
        options: [
          { id: 'opt-2', label: '2 more paper bags', audioText: '2 more' },
          { id: 'opt-3', label: '3 more paper bags', audioText: '3 more' },
          { id: 'opt-4', label: '4 more paper bags', audioText: '4 more' },
        ],
        correctOptionId: 'opt-2',
        hintText: '6 minus 4 equals 2.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'sec-voc01-d1',
        promptText:
          'When shelving jars: older expiry dates go in front, newer dates at the back. Which date goes in FRONT?',
        simplifiedPromptText: 'Older date in front?',
        promptAudioText: 'Older expiry dates go in front. Which date belongs in front?',
        promptVisual: 'Shelf Rotation (FIFO)',
        options: [
          { id: 'opt-jan', label: '12 Jan 2027', audioText: '12 January 2027' },
          { id: 'opt-may', label: '20 May 2027', audioText: '20 May 2027' },
          { id: 'opt-aug', label: '15 Aug 2027', audioText: '15 August 2027' },
        ],
        correctOptionId: 'opt-jan',
        hintText: 'January comes earliest, so it should sell first.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'sec-voc01-a1',
        promptText:
          'Cafe shift checklist: Before handling pastries, what is the required hygiene step?',
        simplifiedPromptText: 'Before pastries?',
        promptAudioText: 'Before handling pastries on shift, what is the required hygiene step?',
        promptVisual: '🥐 Checklist',
        options: [
          {
            id: 'opt-hands',
            label: 'Wash hands and put on food-safe gloves or tongs',
            audioText: 'Wash hands and use gloves or tongs',
          },
          { id: 'opt-phone', label: 'Check social media first', audioText: 'Check phone' },
          { id: 'opt-sweep', label: 'Sweep floor without washing after', audioText: 'Sweep floor' },
        ],
        correctOptionId: 'opt-hands',
        hintText: 'Clean hands and utensils keep food hygienic.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'sec-voc01-e1',
        promptText:
          'Printer paper tray runs empty mid-job. What is the correct workshop troubleshooting order?',
        simplifiedPromptText: 'Paper tray empty?',
        promptAudioText: 'Printer runs out of paper mid-job. What is the proper step?',
        promptVisual: '🖨️ Out of Paper',
        options: [
          {
            id: 'opt-refill',
            label: 'Check tray size guide, refill flat paper stack cleanly, press Resume',
            audioText: 'Refill flat paper stack and resume',
          },
          { id: 'opt-pull', label: 'Force pull wires at the back', audioText: 'Force pull wires' },
          {
            id: 'opt-turnoff',
            label: 'Unplug building wall socket immediately',
            audioText: 'Unplug socket',
          },
        ],
        correctOptionId: 'opt-refill',
        hintText: 'Refill neatly without overloading past the max line.',
        maxRetries: 2,
      },
    ],
  }),
  buildProgressionActivity({
    code: 'SEC-LIFE-01',
    title: 'Independent Home and Laundry Care',
    description: 'Sort laundry loads, read care symbols, and organise safe kitchen prep steps.',
    type: 'VISUAL_MATCHING',
    estimatedMinutes: 6,
    recommendedTier: 'TEEN',
    learningStage: 'SECONDARY',
    ageRange: '13-17',
    subject: 'Life Skills',
    skillCategory: 'Independent Living',
    learningObjectives: [
      'Separate white clothes from dark colours before washing',
      'Recognise safe electrical and kitchen routines at home',
    ],
    coverImageUrl:
      'https://images.unsplash.com/photo-1582735689369-4fe89db7114c?auto=format&fit=crop&w=720&q=80',
    starting: [
      {
        id: 'sec-life01-s1',
        promptText:
          'Before washing a brand-new dark blue jersey, should it be washed with pure white shirts?',
        simplifiedPromptText: 'Wash dark with white?',
        promptAudioText: 'Should a new dark blue jersey be washed with white shirts?',
        promptVisual: '👕 Dark Blue  vs  ⬜ White',
        options: [
          {
            id: 'opt-sep',
            label: 'No, separate dark colours from whites',
            audioText: 'No, separate dark and white loads',
          },
          {
            id: 'opt-mix',
            label: 'Yes, put everything together on hot cycle',
            audioText: 'Yes, mix together',
          },
        ],
        correctOptionId: 'opt-sep',
        hintText: 'Dark dye can stain white clothes.',
        maxRetries: 2,
      },
    ],
    developing: [
      {
        id: 'sec-life01-d1',
        promptText:
          'Your hands are still wet after rinsing a bowl. What should you do before plugging in a kettle?',
        simplifiedPromptText: 'Wet hands + plug?',
        promptAudioText: 'Your hands are wet. What should you do before touching a power plug?',
        promptVisual: '💧 🔌',
        options: [
          {
            id: 'opt-dry',
            label: 'Dry both hands thoroughly with a clean towel',
            audioText: 'Dry hands thoroughly first',
          },
          {
            id: 'opt-plug',
            label: 'Plug it in with wet fingers',
            audioText: 'Plug in with wet fingers',
          },
        ],
        correctOptionId: 'opt-dry',
        hintText: 'Water and electricity must never mix.',
        maxRetries: 2,
      },
    ],
    applying: [
      {
        id: 'sec-life01-a1',
        promptText: 'Which item belongs in the dry pantry cupboard rather than the freezer?',
        simplifiedPromptText: 'Store in pantry?',
        promptAudioText: 'Which food belongs in the dry pantry rather than the freezer?',
        promptVisual: '🗄️ Pantry',
        options: [
          {
            id: 'opt-rice',
            label: 'Uncooked rice in a sealed jar',
            audioText: 'Uncooked rice in a sealed jar',
          },
          { id: 'opt-icecream', label: 'Ice cream tub', audioText: 'Ice cream tub' },
          { id: 'opt-peas', label: 'Frozen green peas', audioText: 'Frozen green peas' },
        ],
        correctOptionId: 'opt-rice',
        hintText: 'Dry grains keep best in sealed pantry containers.',
        maxRetries: 2,
      },
    ],
    extending: [
      {
        id: 'sec-life01-e1',
        promptText:
          'Clothes finish washing in the machine. Leaving wet clothes inside overnight causes what issue?',
        simplifiedPromptText: 'Why hang clothes promptly?',
        promptAudioText: 'Why should damp washed clothes be hung out soon after the cycle ends?',
        promptVisual: '🧺',
        options: [
          {
            id: 'opt-musty',
            label: 'Damp clothes develop a musty smell, so hang them promptly',
            audioText: 'They develop a musty smell, so hang promptly',
          },
          {
            id: 'opt-iron',
            label: 'They iron themselves overnight',
            audioText: 'They iron themselves',
          },
          { id: 'opt-shrink', label: 'They turn into wool', audioText: 'They turn into wool' },
        ],
        correctOptionId: 'opt-musty',
        hintText: 'Air circulation dries clothes fresh and clean.',
        maxRetries: 2,
      },
    ],
  }),
];
