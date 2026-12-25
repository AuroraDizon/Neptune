// Made-up sample novel. Every name and place is invented.
const BOOK = {
  title: 'The Last Ferry to Naiad',
  chapters: [
    { name: 'The ice road', scenes: [
      { name: 'Before the lamps', card: 'Ister wakes the ferry. The dock is empty for the first time in nine years.', note: 'Keep the empty dock quiet. Ister notices it, but doesn\'t say so until the next scene.',
        text: [
          'The ferry took forty minutes to wake, and Ister Vale spent thirty of them with one hand flat against the hull, feeling for the shiver that meant the heaters had caught.',
          'Outside, the plain ran white to the edge of the world. The sun was up, for what that was worth. It was a bright point among other points, and it threw a shadow so thin that Ister had once lost it for a whole afternoon.',
          '“Come on, old girl,” Ister said. The hull shivered. Somewhere below the deck a pump coughed, thought about it, and began to turn.',
          'There were usually people by now. There was usually the cook from the drill station with a sack of post, and the two brothers who never paid, and somebody\'s child asking whether the moon was going to fall. Ister wiped the window with a sleeve and looked down the length of the dock.',
          'The lamps were lit all the way to the end. Nobody stood under them.' ],
        old: [
          { h: 19, label: 'Last night', text: [
            'The ferry took forty minutes to wake. Ister Vale stood with one hand flat against the hull and waited for the heaters.',
            'Outside, the plain ran white to the edge of the world. The sun was up, for what that was worth.',
            '“Come on, old girl,” Ister said, and somewhere below the deck a pump began to turn.',
            'The dock was empty. It had never been empty before.' ] },
          { h: 67, label: 'First draft', text: [
            'It was cold. It was always cold. Ister Vale started the ferry and nobody came.',
            '(Fix this. Start with the hull. Start with a hand on the hull.)' ] } ] },
      { name: 'One passenger', card: 'A stranger with no luggage pays in old coin and asks for Naiad, where nobody has lived for years.', note: 'Oriel lies twice here: about the coin, and about never having been on a ferry.',
        text: [
          'The passenger came at the last minute, walking, which nobody did.',
          '“Naiad,” the passenger said, and put a coin on the counter.',
          'Ister looked at the coin and not at the face. It was a heavy thing with a ship on one side, and it had gone out of use before Ister was born. “There\'s nothing on Naiad.”',
          '“There\'s a landing.”',
          '“There\'s a landing,” Ister agreed. “There\'s a landing the way there\'s a hole in a sock.”',
          'The passenger laughed. It was a good laugh, a little rusty, as though it had been kept in a drawer. “I\'ve never been on a ferry,” the passenger said, and stepped over the high sill without looking down, exactly where everyone who didn\'t know about it always tripped.' ] },
      { name: 'What the ice says', card: 'Crossing the smooth plain. The ice sings when it is about to move.', note: '',
        text: [
          'You learned the ice by ear. That was the first thing Ister\'s aunt had taught, and the last thing too, on a bad line from the hospital at Tarn: listen to the floor.',
          'A low note was good. A low note was the plain turning over in its sleep. When the note climbed you slowed, and when it stopped you stopped, and you stood in the dark with your hand on the brake and did not breathe until it began again.',
          'Halfway across, with the mountains standing up like broken plates in the north, the note stopped.' ] } ] },
    { name: 'The dark side of the road', scenes: [
      { name: 'Standing still', card: 'They wait out the silence. Oriel knows the old signal for it.', note: 'First real conversation. Let them be funny.',
        text: [
          'They waited eleven minutes. Ister counted, because counting was something to do with fear.',
          '“My mother used to knock,” the passenger said at last. “Three and then two. To let it know that somebody was here.”',
          '“Does that work?”',
          '“I\'m still here.” A pause. “She was a terrible driver, though.”',
          'Ister, who had told no one in nine years about the knocking, reached down and rapped on the deck. Three, and then two.' ] },
      { name: 'The coin again', card: 'Ister finds the same ship painted under the ferry\'s own nameplate.', note: 'Plant the nameplate in chapter one!',
        text: [
          'The nameplate had always been loose. Ister had always meant to see to it.',
          'Under the plate the paint was a different blue. Under the blue, no bigger than a thumb, was a ship: the same three sails, the same little flag blowing the wrong way.',
          'Ister put the plate back and held it there a while, as if it might come off again without help.' ] },
      { name: 'Lights on Naiad', card: 'They come over the rise. The landing that closed nine years ago is lit.', note: '',
        text: [
          'From the rise you could see the whole of the old line, and the little moon hanging at the end of it like something left on a hook.',
          '“You said there was nothing there,” said the passenger.',
          'All along the landing on Naiad, one after another, the lamps were coming on.' ] } ] },
    { name: 'The landing', scenes: [
      { name: 'Who lit the lamps', card: 'Someone has kept the landing swept all this time. It isn\'t who Ister hopes.', note: 'Decide: is it the aunt? Too neat?', text: [] },
      { name: 'The ferry goes back empty', card: 'Mirror of the first scene. Ister on the dock, the ferry leaving without a pilot.', note: '', text: [] } ] }
  ],
  people: [
    { name: 'Ister Vale', text: 'Ferry pilot, nine years on the same crossing. Talks to the ferry more than to people. Learned the ice from an aunt.' },
    { name: 'Oriel', text: 'The passenger. No luggage, old money. Has been on this ferry before, a very long time ago.' },
    { name: 'The aunt', text: 'Taught Ister to listen to the ice. Last heard from at Tarn. Never named until chapter three.' } ],
  places: [
    { name: 'The dock', text: 'Twelve lamps, one bench, a counter with a bell that nobody rings.' },
    { name: 'The plain', text: 'Smooth ice, days wide. It hums. When it stops humming, so do you.' },
    { name: 'Naiad', text: 'A small moon with a closed landing at the end of the old line.' } ],
  deep: [
    { h: 15, kind: 'Idea', from: '', text: ['What if the ice isn\'t warning them? What if it\'s answering?'] },
    { h: 40, kind: 'Cut', from: 'One passenger', text: ['Ister had once carried a piano across. It had been the best passenger of the year.'] },
    { h: 90, kind: 'Idea', from: '', text: ['Oriel hums the note the ice stopped on.'] } ]
};
// The three copies used by "Try the syncing".

// Currents: which scenes carry each storyline, by scene name, and what happens to it there.
BOOK.currents = [
  { name: "Ister's path", at: { 'Before the lamps': 'Alone, and proud of it', 'One passenger': 'Takes the fare against better sense', 'What the ice says': 'Does just what the aunt taught', 'Standing still': 'Admits to the knocking', 'The coin again': 'Stops believing in accidents', 'Lights on Naiad': '', 'Who lit the lamps': 'Wants it to be the aunt', 'The ferry goes back empty': 'Stays behind' } },
  { name: "Oriel's path", at: { 'One passenger': 'Lies twice', 'Standing still': 'Tells the truth once', 'Lights on Naiad': "Isn't surprised by the lamps", 'Who lit the lamps': 'Comes home' } },
  { name: 'The ship on the coin', at: { 'One passenger': 'Paid as the fare', 'The coin again': 'Painted under the nameplate' } },
  { name: 'The aunt', at: { 'What the ice says': 'Listen to the floor', 'Who lit the lamps': 'Is it her?' } },
  { name: "The ice's note", at: { 'What the ice says': 'Stops', 'Standing still': 'Answers the knock' } } ];
BOOK.scrap = ['why nine years??\n\nlamps = twelve\n(count them again in ch. 3)\n\nwhat does the bell sound like\nif nobody rings it'];
