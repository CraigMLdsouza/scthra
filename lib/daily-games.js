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
    rightLabel: "SOMETHING THAT SECURES",
    prompt: "A century secures a keeper of time (5)",
    answer: "CLOCK",
    hints: ["C is the Roman numeral for one hundred.", "A synonym for “secures” can be a four-letter noun.", "Put the two parts together: C + LOCK."],
    explanation: "C is 100 in Roman numerals. LOCK can mean to secure. C + LOCK gives CLOCK—the definition is “a keeper of time.”"
  },
  {
    id: "keyboard",
    left: "⌨",
    leftLabel: "KEYS, BUT NO LOCKS",
    right: "␣",
    rightLabel: "A SPACE, BUT NO ROOM",
    prompt: "It has keys but no locks, and space but no room (8)",
    answer: "KEYBOARD",
    hints: ["You use it to enter text into a computer.", "The space clue points to a familiar long key.", "It begins with KEY and ends with BOARD."],
    explanation: "A keyboard has keys, including a space bar, but it has neither door locks nor a physical room inside it."
  },
  {
    id: "photograph",
    left: "☀",
    leftLabel: "LIGHT SOURCE",
    right: "✍",
    rightLabel: "A FORM OF WRITING",
    prompt: "Light and writing combine to preserve a moment (10)",
    answer: "PHOTOGRAPH",
    hints: ["The first part comes from the Greek word for light.", "The second part is a word for writing or drawing.", "Combine PHOTO + GRAPH."],
    explanation: "PHOTO comes from a Greek root meaning light; GRAPH relates to writing or drawing. A photograph is literally a light-made image."
  },
  {
    id: "echo",
    left: "🔊",
    leftLabel: "A SOUND IS MADE",
    right: "↩",
    rightLabel: "IT COMES BACK",
    prompt: "A sound returns after the source falls silent (4)",
    answer: "ECHO",
    hints: ["You might hear one in a canyon.", "It is a reflected sound.", "The answer begins with E."],
    explanation: "An echo is a reflected sound that arrives back at the listener after the original sound."
  },
  {
    id: "shadow",
    left: "🌞",
    leftLabel: "BRIGHT LIGHT",
    right: "◼",
    rightLabel: "A DARK SHAPE",
    prompt: "I follow you in bright light, but vanish in the dark (6)",
    answer: "SHADOW",
    hints: ["It changes shape as the light moves.", "It appears when an object blocks light.", "The answer begins with S and ends with W."],
    explanation: "A shadow is the dark shape formed when an object blocks light. Its shape and length change with the position of the light source."
  },
  {
    id: "web",
    left: "🕸",
    leftLabel: "SPIDER'S WORK",
    right: "🌐",
    rightLabel: "A BROWSER OPENS IT",
    prompt: "A spider spins one; a browser opens millions (3)",
    answer: "WEB",
    hints: ["It is made from connected strands or links.", "The World Wide version connects documents and resources.", "The answer is a three-letter word."],
    explanation: "A web is a network of interlinked strands. The World Wide Web uses links to connect information across the internet."
  },
  {
    id: "binary",
    left: "1",
    leftLabel: "ON",
    right: "0",
    rightLabel: "OFF",
    prompt: "A language of machines, built from just two digits (6)",
    answer: "BINARY",
    hints: ["It is the base-two number system.", "It represents values using only 0 and 1.", "The answer begins with BI."],
    explanation: "Binary is a base-two numeral system. Digital computers represent and process information using combinations of 0s and 1s."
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
