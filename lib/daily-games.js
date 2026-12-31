const inventions = [
  {
    id: "daguerreotype",
    title: "The daguerreotype",
    year: 1839,
    question: "In what year was Daguerre's photographic process publicly announced?",
    subtitle: "Use the year the daguerreotype was announced in France; earlier photographic experiments came before it.",
    explanation: "Louis Daguerre's daguerreotype process was announced in France in 1839. The process fixed an image on a polished, light-sensitive silver-coated plate. This question counts the public announcement milestone.",
    sourceUrl: "https://www.rct.uk/group/381/content/explore/themes/photographic-technologies/daguerreotype",
    sourceLabel: "Royal Collection Trust"
  },
  {
    id: "telephone",
    title: "The telephone",
    year: 1876,
    question: "In what year did the telephone reach its first defining patent milestone?",
    subtitle: "Count Alexander Graham Bell's first telephone patent—not the later spread of telephone networks.",
    explanation: "Alexander Graham Bell received the first telephone patent on 7 March 1876. Three days later, he and Thomas Watson made the first successfully transmitted telephone message. SCTHRA uses the patent year as the answer.",
    sourceUrl: "https://www.si.edu/collections/snapshot/alexander-graham-bells-large-box-telephone",
    sourceLabel: "Smithsonian"
  },
  {
    id: "automobile",
    title: "The first practical petrol automobile",
    year: 1886,
    question: "In what year did Carl Benz patent his pioneering petrol-powered motor car?",
    subtitle: "Use the patent year for the first practical automobile with an internal-combustion engine.",
    explanation: "Carl Benz filed the patent for his gas-engine vehicle on 29 January 1886. The Benz Patent-Motorwagen is widely treated as the first practical automobile powered by an internal-combustion engine.",
    sourceUrl: "https://group.mercedes-benz.com/company/tradition/company-history/1885-1886.html",
    sourceLabel: "Mercedes-Benz Group"
  },
  {
    id: "world-wide-web",
    title: "The World Wide Web",
    year: 1989,
    question: "In what year was the idea for the World Wide Web proposed at CERN?",
    subtitle: "Count Tim Berners-Lee's first proposal, not the later launch of the first website or the public release of the software.",
    explanation: "Tim Berners-Lee proposed the World Wide Web at CERN in 1989 as a way to share information across research institutions. The first browser and server followed in 1990; the software entered the public domain in 1993.",
    sourceUrl: "https://home.cern/science/computing/the-birth-of-the-web",
    sourceLabel: "CERN"
  },
  {
    id: "integrated-circuit",
    title: "The integrated circuit",
    year: 1958,
    question: "In what year was the first integrated circuit demonstrated?",
    subtitle: "Think of the early semiconductor circuit that helped make modern electronics possible.",
    explanation: "In 1958, Texas Instruments engineer Jack Kilby demonstrated an integrated circuit, combining multiple circuit elements on a single piece of semiconductor material.",
    sourceUrl: "https://www.si.edu/object/jack-kilbys-integrated-circuit%3Anmah_689592",
    sourceLabel: "Smithsonian"
  }
];

const puzzles = [
  {
    id: "clock",
    left: "C",
    leftLabel: "100 IN ROMAN NUMERALS",
    right: "🔒",
    rightLabel: "LOCK · TO SECURE",
    prompt: "Timepiece: a century secures it (5)",
    answer: "CLOCK",
    hints: ["The wordplay is C + a four-letter word meaning “secure”.", "C is 100 in Roman numerals; the second part is LOCK.", "C + LOCK gives CLOCK. The definition is “timepiece”."],
    explanation: "C is 100 in Roman numerals. LOCK means to secure. Put them together: C + LOCK = CLOCK, a timepiece."
  },
  {
    id: "keyboard",
    left: "🔑",
    leftLabel: "KEY · IMPORTANT",
    right: "🪵",
    rightLabel: "BOARD · PLANK",
    prompt: "Input device: an important plank (8)",
    answer: "KEYBOARD",
    hints: ["The clue is a charade: two synonyms join together.", "KEY can mean important; BOARD can mean a plank.", "KEY + BOARD gives KEYBOARD."],
    explanation: "KEY can mean important, and a BOARD can be a plank. Join the two parts to get KEYBOARD, an input device."
  },
  {
    id: "notebook",
    left: "♫",
    leftLabel: "NOTE · MUSICAL SOUND",
    right: "📖",
    rightLabel: "BOOK · A VOLUME",
    prompt: "A place to record ideas: a musical sound and a volume (8)",
    answer: "NOTEBOOK",
    hints: ["Look for two words that can each mean something on their own.", "A NOTE is a musical sound; a BOOK is a volume.", "NOTE + BOOK gives NOTEBOOK."],
    explanation: "A NOTE is a musical sound or written mark. A BOOK is a volume. Together they form NOTEBOOK, a place to record ideas."
  },
  {
    id: "sunflower",
    left: "☀",
    leftLabel: "SUN · OUR STAR",
    right: "🌼",
    rightLabel: "FLOWER · A BLOOM",
    prompt: "Tall garden plant: our star and a bloom (9)",
    answer: "SUNFLOWER",
    hints: ["The wordplay joins two things shown in the tiles.", "The first is the star at the centre of our solar system.", "SUN + FLOWER gives SUNFLOWER."],
    explanation: "SUN is our star, and a FLOWER is a bloom. Join them to make SUNFLOWER, the tall garden plant."
  },
  {
    id: "starfish",
    left: "⭐",
    leftLabel: "STAR · CELEBRITY",
    right: "🐟",
    rightLabel: "FISH · SEA CREATURE",
    prompt: "Sea creature: a celebrity and a swimmer (8)",
    answer: "STARFISH",
    hints: ["The first part is another word for a celebrity.", "The second is an aquatic animal.", "STAR + FISH gives STARFISH."],
    explanation: "A STAR is a celebrity, and a FISH is a sea creature. Joined together, they make STARFISH."
  },
  {
    id: "nightmare",
    left: "🌙",
    leftLabel: "NIGHT · DARKNESS",
    right: "🐴",
    rightLabel: "MARE · FEMALE HORSE",
    prompt: "A frightening dream: darkness and a female horse (8)",
    answer: "NIGHTMARE",
    hints: ["The definition is “a frightening dream”.", "NIGHT means darkness; a MARE is a female horse.", "NIGHT + MARE gives NIGHTMARE."],
    explanation: "NIGHT means darkness, and a MARE is a female horse. Combine them to form NIGHTMARE, a frightening dream."
  },
  {
    id: "raincoat",
    left: "🌧",
    leftLabel: "RAIN · WET WEATHER",
    right: "🧥",
    rightLabel: "COAT · OUTER GARMENT",
    prompt: "Wet-weather protection: showers and an outer garment (8)",
    answer: "RAINCOAT",
    hints: ["The definition is something worn in wet weather.", "RAIN is the weather; COAT is the garment.", "RAIN + COAT gives RAINCOAT."],
    explanation: "RAIN is wet weather, and a COAT is an outer garment. Put them together to get RAINCOAT, worn for protection from rain."
  }
];

function daySeed(dateKey) {
  return Number(String(dateKey).replaceAll("-", ""));
}
export function getDailyGamePrompts(dateKey) {
  const seed = daySeed(dateKey);
  const invention = inventions[seed % inventions.length];
  const cryptic = puzzles[seed % puzzles.length];
  return { invention, cryptic };
}
