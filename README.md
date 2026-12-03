# Jester Yang — portfolio

A personal portfolio built as a set of living 3D scenes, with the portfolio laid over them: a blue-hour shore
under a road bridge at home ("This Way Home"; the earlier coastal cove is kept at `?cove=classic`), and a world for each section (Experience above a sea of clouds at night, Notes in a moonlit meadow under an
oak, Contact on a windswept hill). Art is a wall of my paintings (as Bye Dreams).

- Site: https://bye-dreams.github.io/byedreams/
- Email: j683yang@uwaterloo.ca
- GitHub: https://github.com/Bye-Dreams
- LinkedIn: https://www.linkedin.com/in/jester-yang/
- Instagram: https://www.instagram.com/bye_dreams/

Plain HTML, CSS and ES modules on Three.js r160; no build step. Scenes, cloud strips and textures were prepared
with Python and Blender.

## Credits

The paintings, the résumé, the copy and the track `assets/audio/Cove.mp3` are my own. Everything else that is
someone else's work is credited below and in full, file by file, in [`assets/CREDITS.md`](assets/CREDITS.md)
(3D models, HDRIs, textures, photographs, star data, sound recordings, fonts and libraries, with their licences).

### The home shore and the intro

The intro's three pictures are my own paintings, blurred. The home shore is a Blender (Cycles) render composited
live in layers. Built from:

- 3D scans by **Quixel Megascans**, free on **Fab** (Epic Games) under the Fab Standard License: marram, wild,
  tall, tufted, rough meadow and sea wheat grasses, cotton grass, reed grass, giant reed, lady / common / bracken
  ferns, English ivy, Nordic coastal groundcover, clover, chamomile, white everlasting, and Nordic / Icelandic /
  mossy / lichened beach boulders, rocks and rock formations. Only the rendered pictures are published, never the
  scan files.
- **Poly Haven** (CC0): the HDRI "Kloppenheim 07 (Pure Sky)", the models "Island Tree 02" and "Modular Chain-link
  Fence", the textures concrete_wall_003, concrete_wall_008, forest_ground_04, brown_mud_02 and green_metal_rust.
- **ambientCG** (CC0): Fence003 (the chain-link wire).

### Music

Each scene plays its own music (`js/audio/audio-music.js`). These tracks belong to their composers and publishers;
they are used here, credited, in a personal non-commercial portfolio.

| scene | track | composer / artist | from |
|---|---|---|---|
| Cove | 風の伝説 (Legend of the Wind) | Joe Hisaishi | *Nausicaä of the Valley of the Wind* soundtrack |
| Contact | Geysers and Gullies | Vincent Diamante | *Sky (Original Game Soundtrack) Vol. 4*, 2022 |
| Contact | Legend of the Wind | Yu-Peng Chen / HOYO-MiX | *Genshin Impact – City of Winds and Idylls (OST)*, 2020 |
| Contact | Pure Sky | Yu-Peng Chen / HOYO-MiX | *Genshin Impact – The Wind and the Star Traveler (OST)*, 2020 |
| Experience | The Waters Above | Vincent Diamante | *Sky (Original Game Soundtrack) Vol. 1*, 2020 |
| Experience | 苍穹海 | not identified | — |
| Notes | Genshin Impact Main Theme | Yu-Peng Chen / HOYO-MiX | *Genshin Impact – The Wind and the Star Traveler (OST)*, 2020 |
| Notes | The House at Swamp Bottom | Joe Hisaishi | *Spirited Away* soundtrack, 2001 |
| Notes | While Cutting Tomatoes | Takatsugu Muramatsu | *When Marnie Was There* soundtrack, 2014 |

`assets/private/audio/Experience - 1034643047.mp3` is a short fragment that the site does not play.

### Sound recordings (CC BY-NC)

Kept in `assets/private/audio/sfx/` for the sound lab, not played by the site:

- "Wind through a Balsam Poplar (Populus balsamifera) grove in Healy, Alaska" by betchkal, https://freesound.org/people/betchkal/sounds/148921/ (CC BY-NC 4.0)
- "Soft wind through marsh reeds" by arnaud coutancier, https://freesound.org/people/arnaud%20coutancier/sounds/528699/ (CC BY-NC 3.0)
- "soft wind noise in pine trees" by jgrzinich, https://freesound.org/people/jgrzinich/sounds/329805/ (CC BY-NC 4.0)

The recorded wind, grass and leaf beds the scenes do play are CC BY 4.0 Freesound recordings, credited in
`assets/CREDITS.md` ("Recorded scene beds").

### Images of unknown source

`assets/private/notes/cloud-owner-*.webp` (not shown by the site) and the concept images behind
`assets/cove-plate/` and the Experience sky were supplied by me as references; their original sources are not
known.

### Shared-alike files

The cloud strips of the cove, Contact, Notes and Experience are built from CC BY-SA photographs (Wikimedia
Commons and others, listed in `assets/CREDITS.md`) and are shared under CC BY-SA 4.0 in turn.

### Libraries

Three.js (MIT), KaTeX (MIT) and the self-hosted fonts (SIL Open Font License), with their licences in
`assets/CREDITS.md`.
