/**
 * Hunger Games AI — Dynamic Thematic Arena Synthesizer
 * Procedurally generates arena-specific Cataclysms and themed NPC/Mutt batches
 * tailored to arbitrary user-defined arenas (factories, robots, plants, biomes, sci-fi, etc.).
 */

import { PRNG } from "../prng";
import type { NPCCombatant } from "../types";
import { getArenaSnippet, getArenaWords } from "./arena-text";
import { synthesizeNpcBatchFromDescription } from "./npc-generator";

export interface SynthesizedCataclysm {
  name: string;
  description: string;
  hazardType: string;
}

/** A danger that strikes one encounter. A cataclysm strikes the whole arena. */
export type ArenaHazard = Required<Pick<NPCCombatant, "name" | "threatLevel" | "description">>;

/** What nights are like in an arena. Neither list may be empty. */
export interface ArenaNight {
  /** What wears down, or kills, a tribute without shelter. Completes "... kept them awake" and "... killed them". */
  dangers: string[];
  /** Where tributes hide. Completes "Hidden ...". */
  shelters: string[];
}

interface ThematicArenaProfile {
  /** In lowercase. */
  triggers: string[];
  cataclysms: Array<{ name: string; description: string; hazardType: string }>;
  hazards: ArenaHazard[];
  night: ArenaNight;
  npcPool: string[];
}

const THEMATIC_PROFILES: ThematicArenaProfile[] = [
  // 1. Sawmill / Logging / Timber Complex
  {
    triggers: [
      "sawmill", "logging", "lumber", "saw", "timber", "woodcut", "carpenter", "sawdust", "log"
    ],
    cataclysms: [
      {
        name: "High-Speed Circular Saw Surge & Silo Collapse",
        description: "Floor-mounted circular saws break free from their tracks and careen wildly across sawdust drifts, while overhead suspension ropes snap, sending hundreds of tons of massive hanging logs crashing through multi-story wooden scaffolding.",
        hazardType: "saw_surge",
      },
      {
        name: "Explosive Sawdust Deflagration & Log Flume Deluge",
        description: "Dense clouds of suspended sawdust ignite in a blinding thermobaric flash explosion that engulfs the multi-story towers, while ruptured sluice flumes flood the ground in roaring torrents of churning timber.",
        hazardType: "sawdust_firestorm",
      },
    ],
    hazards: [
      { name: "Runaway Log Roll", threatLevel: "lethal", description: "A stack of felled trunks breaks loose and rolls through everything in its path." },
      { name: "Unguarded Saw Blade Start-Up", threatLevel: "lethal", description: "Dormant saw blades whir to life along the whole cutting line." },
      { name: "Sawdust Flash Fire", threatLevel: "moderate", description: "Drifting sawdust catches a spark and burns through the air in a single flash." },
      { name: "Snapping Hoist Cable", threatLevel: "moderate", description: "An overloaded steel cable parts and whips across the work floor." },
      { name: "Splintering Floorboards", threatLevel: "minor", description: "Rotten planks give way over the machinery pit below." },
    ],
    night: {
      dangers: ["the cold draught through the broken walls", "sawdust in the air that burned the throat", "the grinding of machines that never stopped"],
      shelters: ["inside an empty sawdust silo", "under a stack of planks", "on a maintenance gantry high above the saws", "behind a wall of stacked logs", "in the cab of a rusted log loader", "between the rafters of a drying shed"],
    },
    npcPool: [
      "Rogue Tracked Circular Saw Bots",
      "Hydraulic Timber Claw Mechs",
      "Sawdust Stalker Hounds",
      "Splinter-Bark Golems",
      "High-Speed Cable Pulley Drones",
    ],
  },

  // 2. Robotic / Factory / Industrial / Lasers / Tech / Machinery
  {
    triggers: [
      "robot", "laser", "factory", "machine", "mechanical", "cyber", "industrial",
      "drone", "foundry", "facility", "tech", "automated", "turret", "circuit",
      "steel", "gear", "piston", "android", "cyborg", "metal", "assembly", "hydraulics"
    ],
    cataclysms: [
      {
        name: "Automated Factory Lockdown & Sweeping Laser Grid",
        description: "The facility's defense matrix initiates a lethal security purge, sweeping crisscrossing high-intensity laser grids and venting boiling hydraulic coolant across the factory floor.",
        hazardType: "laser_grid",
      },
      {
        name: "Foundry Core Meltdown & Molten Slag Deluge",
        description: "The primary smelting crucibles rupture amidst screaming klaxons, sending blinding white-hot molten metal surging down assembly lines and conveyor ramps.",
        hazardType: "foundry_meltdown",
      },
      {
        name: "High-Voltage Arc Flash & Superheated Steam Rupture",
        description: "Severed industrial power conduits arc blinding electrical currents across conductive steel catwalks, bursting high-pressure steam conduits in deafening blasts.",
        hazardType: "electrical_arc",
      },
    ],
    hazards: [
      { name: "Sweeping Laser Barrier", threatLevel: "lethal", description: "A cutting beam slides along the walkway at waist height." },
      { name: "Molten Metal Spill", threatLevel: "lethal", description: "A crucible tips and pours glowing metal over the floor." },
      { name: "Steam Pipe Burst", threatLevel: "moderate", description: "A pressurized pipe splits and fills the passage with scalding steam." },
      { name: "Live Cable Fall", threatLevel: "moderate", description: "A torn power cable drops and arcs across the metal grating." },
      { name: "Conveyor Belt Surge", threatLevel: "minor", description: "The assembly line jerks to full speed underfoot." },
    ],
    night: {
      dangers: ["the heat and fumes of the machines", "the deafening noise of the assembly lines", "searchlights that swept the floor without a pause"],
      shelters: ["inside an empty cargo container", "in a ventilation shaft", "behind a row of dead machines", "on top of a stopped conveyor belt", "in a locker room with a jammed door", "under the floor grates"],
    },
    npcPool: [
      "Laser-Mounted Patrol Drones",
      "Overheated Assembly Mechs",
      "Hydraulic Stamping Sentries",
      "High-Voltage Arc Automata",
      "Plasma Blade Infiltrators",
      "Conveyor Scrapper Bots",
    ],
  },

  // 2. Domestic / Living Room / Carnivorous Houseplants / Household
  {
    triggers: [
      "plant", "house", "room", "living", "carpet", "furniture", "vine", "spore",
      "fern", "vacuum", "cleaner", "pot", "kitchen", "indoor", "domestic", "flower",
      "garden", "carnivorous", "foliage", "moss", "ivy"
    ],
    cataclysms: [
      {
        name: "Rampant Chlorophyll Surge & Rogue Vacuum Purge",
        description: "Carnivorous houseplant vines explode in violent growth, crushing drywall and furniture while a feral heavy-duty vacuum cleaner tears through the carpet with whirring titanium intake blades.",
        hazardType: "plant_surge",
      },
      {
        name: "Suffocating Toxic Pollen Bloom & Spore Cloud",
        description: "Overgrown exotic floral bulbs detonate in unison, filling the enclosed rooms with blinding, hallucinogenic golden pollen and asphyxiating neurotoxins.",
        hazardType: "spore_cloud",
      },
      {
        name: "Collapsing Ceiling Fixtures & Barbed Briar Avalanche",
        description: "Intertwined leafy tendrils wrench down ceiling beams and chandeliers, burying combatants under an avalanche of splintered furniture and razor-sharp thorns.",
        hazardType: "debris_collapse",
      },
    ],
    hazards: [
      { name: "Strangling Vine Growth", threatLevel: "lethal", description: "Vines shoot out of the pots and tighten around whatever moves." },
      { name: "Corrosive Sap Burst", threatLevel: "lethal", description: "A swollen stem splits and sprays burning sap." },
      { name: "Toppling Wardrobe", threatLevel: "moderate", description: "Heavy furniture tips over without warning." },
      { name: "Pollen Cloud", threatLevel: "moderate", description: "A flower opens and floods the room with choking pollen." },
      { name: "Slippery Watering Spill", threatLevel: "minor", description: "Water spreads over the floor and takes every foothold away." },
    ],
    night: {
      dangers: ["damp, stale air that made it hard to breathe", "crawling insects that bit through cloth", "a cold draught along the floor"],
      shelters: ["behind a heavy curtain", "under a huge piece of furniture", "between the broad leaves of a potted plant", "inside an empty cupboard", "behind a row of old books", "in the folds of a fallen blanket"],
    },
    npcPool: [
      "Carnivorous Monstera Vines",
      "Feral Robotic Vacuums",
      "Toxic Pollen Pitchers",
      "Barbed Strangler Ivy Packs",
      "Serrated Cactus Golems",
    ],
  },

  // 3. Volcanic / Lava / Caldera / Fire / Magma / Ash
  {
    triggers: ["lava", "volcano", "caldera", "magma", "obsidian", "sulfur", "fire", "cinder", "flame", "pyroclastic"],
    cataclysms: [
      {
        name: "Tectonic Caldera Rupture & Magma Surge",
        description: "Shifting obsidian tectonic plates fracture violently, releasing surging rivers of incandescent molten magma and blinding sulfurous steam vents across the entire sector.",
        hazardType: "magma",
      },
      {
        name: "Pyroclastic Ash Cloud & Suffocating Gas Eruption",
        description: "A superheated avalanche of choking volcanic ash and toxic sulfur gas descends from the caldera rim, blotting out the sky and scalding exposed skin.",
        hazardType: "ash",
      },
      {
        name: "Subterranean Magma Vent Detonation",
        description: "Pressurized underground magma pockets explode upward in searing geysers of liquid fire, shattering basalt pillars and collapsing bridges.",
        hazardType: "eruption",
      },
    ],
    hazards: [
      { name: "Lava Tongue", threatLevel: "lethal", description: "A narrow stream of lava breaks through the crust and cuts off the path." },
      { name: "Sulfur Gas Pocket", threatLevel: "lethal", description: "A crack in the rock breathes out suffocating gas." },
      { name: "Falling Cinders", threatLevel: "moderate", description: "Glowing cinders rain down from the rim." },
      { name: "Scalding Steam Vent", threatLevel: "moderate", description: "The ground hisses open and throws up a column of steam." },
      { name: "Brittle Obsidian Crust", threatLevel: "minor", description: "The black glass underfoot cracks into razor-sharp plates." },
    ],
    night: {
      dangers: ["the heat that rose off the lava", "sulfur fumes that burned the lungs", "hot ash that fell until dawn"],
      shelters: ["in a cooled lava tube", "behind a wall of black basalt", "in a crack high on the crater wall", "behind a cooled lava dome", "in a hollow left by a burst gas bubble", "between two basalt columns"],
    },
    npcPool: [
      "Obsidian Hound Mutts",
      "Magma Viper Swarm",
      "Volcanic Ash Stalker Predators",
      "Sulfur-Scaled Razor Lizards",
      "Cinder-Winged Night Bats",
    ],
  },

  // 4. Arctic / Ice / Snow / Glacier / Tundra / Blizzard
  {
    triggers: ["ice", "snow", "glacier", "blizzard", "freeze", "arctic", "boreal", "sub-zero", "frost", "tundra"],
    cataclysms: [
      {
        name: "Flash Arctic Blizzard Whiteout",
        description: "A sudden hundred-mile-per-hour blizzard engulfs the arena, dropping ambient temperatures below negative forty and blinding all visibility with razor-sharp ice crystals.",
        hazardType: "blizzard",
      },
      {
        name: "Glacial Crevasse Rupture & Catastrophic Avalanche",
        description: "The frozen terrain cracks open into bottomless icy abysses as millions of tons of glacial pack ice thunder down the slopes.",
        hazardType: "avalanche",
      },
      {
        name: "Sub-Zero Freezing Fog Wave",
        description: "A dense, supernatural freezing fog rolls through the ravines, causing flash hypothermia and frostbite on immediate contact with breathing tributes.",
        hazardType: "frost",
      },
    ],
    hazards: [
      { name: "Crevasse Ice Collapse", threatLevel: "lethal", description: "The ice bridge gives way over a deep crevasse." },
      { name: "Sudden Whiteout", threatLevel: "lethal", description: "Wind and snow erase every direction within seconds." },
      { name: "Falling Icicles", threatLevel: "moderate", description: "Heavy icicles break off overhead." },
      { name: "Snow Slab Slide", threatLevel: "moderate", description: "A slab of packed snow slips down the slope." },
      { name: "Thin Ice", threatLevel: "minor", description: "The frozen surface cracks above freezing water." },
    ],
    night: {
      dangers: ["the freezing wind", "snow that soaked every layer of clothing", "a cold that made it dangerous to fall asleep"],
      shelters: ["in a cave dug into the snow", "behind a ridge of blue ice", "under an overhang of frozen rock", "in a narrow crack in the glacier", "behind a frozen waterfall", "between snow-covered boulders"],
    },
    npcPool: [
      "Glacial Dire Wolves",
      "Frost-Fang Burrower Mutts",
      "Blizzard Sabre Wyrms",
      "Arctic Apex Cave Bears",
      "Razor-Ice Falcon Mutts",
    ],
  },

  // 5. Jungle / Forest / Woodland / Swamp / Marsh
  {
    triggers: ["jungle", "forest", "woodland", "tree", "canopy", "rainforest", "swamp", "marsh", "pine"],
    cataclysms: [
      {
        name: "Corrosive Acid Fog Deluge",
        description: "A sickly chartreuse fog sweeps through the dense canopy, burning flesh on contact, dissolving organic matter, and forcing tributes into desperate headlong flight.",
        hazardType: "acid_fog",
      },
      {
        name: "Arboreal Wildfire Firestorm",
        description: "An unquenchable chemical wildfire ignited by Capitol jets races across the treetops, turning the forest floor into an inescapable furnace.",
        hazardType: "firestorm",
      },
      {
        name: "Blinding Toxic Spore Cloud Bloom",
        description: "Genetically modified flora detonate in unison, discharging dense clouds of hallucinogenic and lethal nerve toxins throughout the underbrush.",
        hazardType: "spore_cloud",
      },
    ],
    hazards: [
      { name: "Corrosive Acid Fog", threatLevel: "lethal", description: "A pale fog drifts between the trunks and blisters bare skin." },
      { name: "Capitol Wildfire Wall", threatLevel: "lethal", description: "A line of fire sweeps through the undergrowth." },
      { name: "Falling Dead Tree", threatLevel: "moderate", description: "A rotten trunk comes down with a long crack." },
      { name: "Quicksand Mire", threatLevel: "moderate", description: "The mud turns liquid and pulls at every step." },
      { name: "Thorn Thicket", threatLevel: "minor", description: "The path closes into a wall of long thorns." },
    ],
    night: {
      dangers: ["cold rain that did not stop until dawn", "swarms of biting insects", "mud and damp that crept into every wound"],
      shelters: ["high in the branches of a tree", "inside a hollow trunk", "under a roof of broad leaves", "behind a small waterfall", "between the roots of a huge tree", "in a thicket of thorns"],
    },
    npcPool: [
      "Tracker Jacker Swarms",
      "Venom-Spitting Lizard Mutts",
      "Carnivorous Tree Panther Mutts",
      "Shadow Creeper Serpents",
      "Serrated Mandrill Packs",
    ],
  },

  // 6. Desert / Dunes / Sand / Wasteland / Canyon
  {
    triggers: ["desert", "sand", "dune", "wasteland", "arid", "sun", "canyon"],
    cataclysms: [
      {
        name: "Blinding Glass-Sand Dust Storm",
        description: "A gale-force haboob carries pulverized glass and burning sand, stripping foliage, lacerating unprotected skin, and suffocating unwary combatants.",
        hazardType: "sandstorm",
      },
      {
        name: "Seismic Sinkhole Chasm",
        description: "The unstable desert basin collapses into colossal subterranean sinkholes, swallowing entire dunes and pulling tributes toward the maw.",
        hazardType: "sinkhole",
      },
    ],
    hazards: [
      { name: "Sinkhole", threatLevel: "lethal", description: "The sand funnels away into a hole that keeps growing." },
      { name: "Glass-Sand Gust", threatLevel: "lethal", description: "The wind picks up sand mixed with ground glass." },
      { name: "Rockfall", threatLevel: "moderate", description: "Sun-split rock breaks off the canyon wall." },
      { name: "Scorching Heat Wave", threatLevel: "moderate", description: "The air heats until every breath burns." },
      { name: "Shifting Dune", threatLevel: "minor", description: "The slope of a dune slides away underfoot." },
    ],
    night: {
      dangers: ["the bitter cold that follows a desert day", "sand that the wind drove into eyes and wounds", "thirst"],
      shelters: ["in the lee of a high dune", "in a shallow cave in the canyon wall", "under a ledge of red rock", "between the ribs of a huge skeleton", "in a dry well", "behind a wall of fallen boulders"],
    },
    npcPool: [
      "Giant Dune Scorpion Mutts",
      "Razor-Jaw Sand Crawler Swarms",
      "Dust Stalker Hyena Mutts",
      "Sun-Scaled Venom Adders",
    ],
  },

  // 7. Water / Ocean / Sea / Coastal / Reef
  {
    triggers: ["water", "ocean", "island", "sea", "tidal", "reef", "beach"],
    cataclysms: [
      {
        name: "Tidal Surge Tsunami Inundation",
        description: "A towering sixty-foot wave of turbulent black seawater crashes across the shores, sweeping tributes into rip currents and shattering shoreline barricades.",
        hazardType: "tsunami",
      },
      {
        name: "Boiling Geyser & Undertow Surge",
        description: "Submerged geothermal vents boil the surrounding waters, creating scalding steam vortices and treacherous undertows.",
        hazardType: "boiling_waters",
      },
    ],
    hazards: [
      { name: "Flash Tsunami Surge", threatLevel: "lethal", description: "A single high wave rushes over the shore." },
      { name: "Rip Current", threatLevel: "lethal", description: "The water pulls hard away from land." },
      { name: "Boiling Vent", threatLevel: "moderate", description: "The water nearby starts to boil from below." },
      { name: "Collapsing Shoreline", threatLevel: "moderate", description: "The wet ground breaks off and slides into the water." },
      { name: "Razor Coral", threatLevel: "minor", description: "Sharp coral hides just under the surface." },
    ],
    night: {
      dangers: ["the cold wet wind off the water", "the rising tide, which reached one resting place after another", "salt water in open wounds"],
      shelters: ["in a cave above the tide line", "under an overturned boat hull", "between the roots of a palm", "in dense brush above the beach", "behind a wall of driftwood", "on a rock that the waves could not reach"],
    },
    npcPool: [
      "Carnivorous Reef Shark Mutts",
      "Venomous Electric Ray Swarms",
      "Spike-Fin Amphibian Stalkers",
      "Tidal Moray Predators",
    ],
  },

  // 8. Space / Sci-Fi / Void / Zero-G / Alien / Cyberpunk
  {
    triggers: ["space", "alien", "void", "star", "station", "gravity", "nebula", "neon", "cyberpunk", "hologram", "matrix"],
    cataclysms: [
      {
        name: "Catastrophic Airlock Decompression & Void Venting",
        description: "Explosive atmospheric decompression tears through breached bulkheads, sucking tributes toward the vacuum of space amidst screaming emergency klaxons.",
        hazardType: "decompression",
      },
      {
        name: "Artificial Gravity Inversion & Kinetic Shockwave",
        description: "The station's gravitational stabilizers fail, violently hurling tributes toward the ceiling before slamming them back down into jagged debris.",
        hazardType: "gravity_inversion",
      },
    ],
    hazards: [
      { name: "Hull Breach", threatLevel: "lethal", description: "A panel tears open and the air rushes out." },
      { name: "Plasma Conduit Rupture", threatLevel: "lethal", description: "A conduit bursts and sprays burning plasma." },
      { name: "Gravity Failure", threatLevel: "moderate", description: "The gravity cuts out, then slams back on." },
      { name: "Closing Bulkhead", threatLevel: "moderate", description: "A heavy bulkhead door drops without an alarm." },
      { name: "Coolant Leak", threatLevel: "minor", description: "Freezing coolant spreads across the deck." },
    ],
    night: {
      dangers: ["thin air that left them gasping", "the cold that came through the outer wall", "a warning siren that never stopped"],
      shelters: ["in an unlit service duct", "inside a sealed storage pod", "behind a dead control console", "under the floor panels", "in an empty crew cabin", "between two fuel tanks"],
    },
    npcPool: [
      "Void-Stalker Parasites",
      "Pressurized Security Drones",
      "Holographic Decoy Phantoms",
      "Zero-G Chittering Xenomorphs",
    ],
  },

  // 9. Underground / Caves / Caverns / Subterranean
  {
    triggers: ["cave", "underground", "subterranean", "mine", "cavern", "chasm", "stalactite", "tunnel"],
    cataclysms: [
      {
        name: "Seismic Cavern Collapse & Stalactite Rain",
        description: "A massive tectonic tremor destabilizes the ceiling, sending razor-sharp limestone stalactites plunging like spears amidst choking pulverized stone dust.",
        hazardType: "cavern_collapse",
      },
      {
        name: "Methane Pocket Ignition & Flash Firestorm",
        description: "Trapped subterranean gases ignite into an inescapable fireball that races through tight tunnels, consuming oxygen in an instant.",
        hazardType: "gas_firestorm",
      },
    ],
    hazards: [
      { name: "Tunnel Cave-In", threatLevel: "lethal", description: "The ceiling of the passage comes down." },
      { name: "Firedamp Explosion", threatLevel: "lethal", description: "Trapped gas ignites and a flame races through the tunnel." },
      { name: "Falling Stalactites", threatLevel: "moderate", description: "Stone spikes break off the ceiling." },
      { name: "Underground Flood", threatLevel: "moderate", description: "Black water rises fast through the passage." },
      { name: "Crumbling Ledge", threatLevel: "minor", description: "The narrow ledge breaks away along the drop." },
    ],
    night: {
      dangers: ["the damp cold of the rock", "foul air that gathered in the low tunnels", "water that dripped from the ceiling all night"],
      shelters: ["in a narrow side tunnel", "on a ledge above an underground pool", "behind a curtain of stone columns", "in an abandoned mine cart", "behind a pile of fallen rock", "in a dry crack high in the wall"],
    },
    npcPool: [
      "Subterranean Blind Stalkers",
      "Venom-Fanged Chasm Bats",
      "Burrowing Centipede Swarms",
      "Cave Lurker Arachnids",
    ],
  },

  // 10. Urban Ruins / City / Decaying Monoliths / Concrete
  {
    triggers: ["ruin", "city", "urban", "concrete", "skyscraper", "monolith", "asphalt", "decay", "street"],
    cataclysms: [
      {
        name: "Skyscraper Facade Collapse & Concrete Deluge",
        description: "Weakened architectural foundations give way, raining thousands of tons of pulverized concrete, jagged rebar, and shattered glass across the avenues.",
        hazardType: "concrete_collapse",
      },
      {
        name: "Subway Inundation & Toxic Sump Rupture",
        description: "Ruptured underground sewer and water mains flood the ruined boulevards with raging torrents of toxic, contaminated chemical sludge.",
        hazardType: "toxic_flood",
      },
    ],
    hazards: [
      { name: "Collapsing Facade", threatLevel: "lethal", description: "The front of a building leans out and falls into the street." },
      { name: "Gas Main Explosion", threatLevel: "lethal", description: "A buried gas main blows up the pavement." },
      { name: "Shattering Windows", threatLevel: "moderate", description: "Whole floors of glass break and rain down." },
      { name: "Burst Sewer Main", threatLevel: "moderate", description: "Foul water erupts from the drains and floods the street." },
      { name: "Sagging Stairwell", threatLevel: "minor", description: "The concrete stairs crack and drop a flight." },
    ],
    night: {
      dangers: ["the wind that howled through the empty windows", "smoke from fires that still burned in the ruins", "freezing rain through a broken roof"],
      shelters: ["on the top floor of a gutted building", "in a flooded basement", "inside the wreck of a bus", "in a lift that had stopped between two floors", "behind the counter of an empty shop", "in a dry storm drain"],
    },
    npcPool: [
      "Feral City Stray Hound Packs",
      "Sewer Stalker Alligator Mutts",
      "Razor-Claw Scavenger Birds",
      "Armored Infiltration Androids",
    ],
  },
];

const DEFAULT_CATACLYSMS: SynthesizedCataclysm[] = [
  {
    name: "Capitol Electric Forcefield Pulse Wave",
    description: "The Gamemakers recalibrate the perimeter forcefield, sending a crackling shockwave of electromagnetic lightning and concussive thunder surging toward the center.",
    hazardType: "forcefield_pulse",
  },
  {
    name: "Engineered Toxic Aerosol Deluge",
    description: "Concealed nozzles across the arena spray a heavy, pungent aerosol cloud that burns the lungs and forces all surviving combatants out of hiding.",
    hazardType: "toxic_gas",
  },
  {
    name: "Enclosing Arena Wall of Fire",
    description: "Coordinated jet bursts unleash an advancing wall of chemical flame, driving tributes inexorably toward a bloody convergence.",
    hazardType: "firewall",
  },
];

/** For arenas that match no profile. They fit anywhere, because the Gamemakers build them. */
const DEFAULT_HAZARDS: ArenaHazard[] = [
  { name: "Concealed Pit Trap", threatLevel: "lethal", description: "The ground opens over a deep pit that the Gamemakers have dug." },
  { name: "Choking Gas Release", threatLevel: "lethal", description: "Hidden nozzles hiss and fill the air with a burning gas." },
  { name: "Electrified Ground", threatLevel: "moderate", description: "A current runs through the ground for a few seconds." },
  { name: "Sudden Collapse", threatLevel: "moderate", description: "Part of the surroundings breaks loose and comes down." },
  { name: "Blinding Flash Trap", threatLevel: "minor", description: "A burst of white light goes off at eye level." },
];

/** For arenas that match no profile. */
const DEFAULT_NIGHT: ArenaNight = {
  dangers: ["the cold", "a wind that never let up", "strange lights and noises that the Gamemakers sent all night"],
  shelters: ["in a narrow gap out of sight", "on high ground with a view of every approach", "under a cover made of debris", "in a hollow behind loose stones", "where two walls almost met", "in a shallow pit covered with scraps"],
};

/** Shorter triggers hide inside unrelated words, such as "ice" in "device", so they must be a whole word. */
const MIN_PREFIX_TRIGGER_LENGTH = 5;

/** The profile whose triggers match the most words of the arena text. */
function findArenaProfile(arenaName: string, arenaDescription: string): ThematicArenaProfile | undefined {
  const words = `${arenaName} ${arenaDescription}`.toLowerCase().split(/[^a-z-]+/);
  const isMatch = (word: string, trigger: string) =>
    trigger.length >= MIN_PREFIX_TRIGGER_LENGTH
      ? word.startsWith(trigger)
      : word === trigger || word === `${trigger}s`;

  let best: { profile: ThematicArenaProfile; score: number } | undefined;
  for (const profile of THEMATIC_PROFILES) {
    const score = words.filter((word) => profile.triggers.some((trigger) => isMatch(word, trigger))).length;
    if (score > (best?.score ?? 0)) best = { profile, score };
  }
  return best?.profile;
}

/** Picks a hazard that fits the arena. */
export function pickArenaHazard(params: { arenaName?: string; arenaDescription?: string; prng: PRNG }): ArenaHazard {
  const { arenaName = "", arenaDescription = "", prng } = params;
  return prng.pickOne(findArenaProfile(arenaName, arenaDescription)?.hazards ?? DEFAULT_HAZARDS);
}

export function getArenaNight(arenaName: string, arenaDescription: string): ArenaNight {
  return findArenaProfile(arenaName, arenaDescription)?.night ?? DEFAULT_NIGHT;
}

/**
 * Dynamically synthesizes an ad-hoc cataclysm from arbitrary user arena text
 * when no static profile triggers match.
 */
function synthesizeAdHocCataclysm(
  arenaName: string,
  arenaDescription: string,
  prng: PRNG
): SynthesizedCataclysm {
  const words = getArenaWords(`${arenaName} ${arenaDescription}`);

  const subjects = words.length > 0 ? words : ["Perimeter", "Arena", "Sector"];
  const prefixes = ["Catastrophic", "Seismic", "Unrelenting", "Violent", "Devastating", "Apex", "Overwhelming"];
  const disasterNouns = ["Inundation", "Shockwave", "Rupture", "Deluge", "Surge", "Firestorm", "Collapse", "Meltdown"];

  const subject1 = prng.pickOne(subjects);
  const subject2 = prng.pickOne(subjects);
  const prefix = prng.pickOne(prefixes);
  const noun = prng.pickOne(disasterNouns);

  const name = subject1 !== subject2
    ? `${prefix} ${subject1} & ${subject2} ${noun}`
    : `${prefix} ${subject1} ${noun}`;

  const snippet = arenaDescription.trim().length > 10
    ? getArenaSnippet(arenaDescription, 100)
    : arenaName || "the arena environment";

  const description = `A catastrophic Gamemaker disaster erupts directly from ${snippet}: extreme environmental pressures and chaotic hazards sweep the sector, forcing every tribute to scramble for survival.`;

  return {
    name,
    description,
    hazardType: "environmental_cataclysm",
  };
}

/**
 * Procedurally matches arena description keywords or dynamically synthesizes
 * a tailored arena Cataclysm for any arbitrary user prompt.
 */
export function synthesizeArenaCataclysm(params: {
  arenaName?: string;
  arenaDescription?: string;
  prng: PRNG;
}): SynthesizedCataclysm {
  const { arenaName = "", arenaDescription = "", prng } = params;

  // 1. Check thematic profiles
  const profile = findArenaProfile(arenaName, arenaDescription);
  if (profile) return prng.pickOne(profile.cataclysms);

  // 2. If user provided rich custom text but no profile matched, dynamically synthesize an ad-hoc disaster
  if (arenaDescription.trim().length > 10 || arenaName.trim().length > 5) {
    return synthesizeAdHocCataclysm(arenaName, arenaDescription, prng);
  }

  // 3. Default fallback
  return prng.pickOne(DEFAULT_CATACLYSMS);
}

/**
 * Procedurally generates a batch of themed apex predator/mutt names matching the arena.
 * Backed by the dynamic npc-generator for 100% thematic coverage across any arena.
 */
export function synthesizeThemedArenaNpcs(params: {
  arenaName?: string;
  arenaDescription?: string;
  prng: PRNG;
  count?: number;
}): string[] {
  const { arenaName = "", arenaDescription = "", prng, count = 4 } = params;
  const batch = synthesizeNpcBatchFromDescription({
    arenaName,
    arenaDescription,
    prng,
    count,
  });

  return batch.map((npc) => npc.name);
}
