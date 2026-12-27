import { PETAL_PALETTES } from "./palettes";
import { FLOWER_TYPES, type FlowerType } from "./types";

export interface FlowerInfo {
  type: FlowerType;
  name: string;
  latin: string;
  color: string;
  family: string;
  description: string;
  detail: string;
}

export const FLOWERS: FlowerInfo[] = [
  {
    type: "jade-vine",
    name: "Jade Vine",
    latin: "Strongylodon macrobotrys",
    family: "Fabaceae",
    color: "#2dc7a4",
    description:
      "Luminous turquoise-jade claws cascade.\nReflexed banners and hooked keels hang on a liana.",
    detail:
      "Hanging pseudoracemes carry curved beak-like jade-turquoise papilionoid flowers with reflexed banners, short lateral wings, ten enclosed diadelphous stamens, a curved style, round-toothed campanulate calyces, and compound trifoliate leaves on a woody climbing shoot.",
  },
  {
    type: "borage",
    name: "Borage",
    latin: "Borago officinalis",
    family: "Boraginaceae",
    color: PETAL_PALETTES.borage.body,
    description:
      "Cobalt stars, nodding gently.\nWhite crowns around a dark beak.",
    detail:
      "An arching, bristly shoot uncoils a nodding scorpioid cyme of vivid blue five-lobed star corollas. Raised notched white faucal scales ring a dark purple-black cone of connivent anthers with erect basal appendages, backed by persistent hairy green calyces and rough ovate leaves.",
  },
  {
    type: "gloriosa",
    name: "Gloriosa Lily",
    latin: "Gloriosa superba",
    family: "Colchicaceae",
    color: "#d83a22",
    description:
      "Crisped flame tepals sweeping back.\nSix radiating anthers and a bent style.",
    detail:
      "Six free, strongly reflexed undulate tepals crown a nodding pedicel above a three-lobed superior ovary, six spreading versatile anthers, an abruptly angled trifid style, and tendril-tipped leaves.",
  },
  {
    type: "kangaroo-paw",
    name: "Red Kangaroo Paw",
    latin: "Anigozanthos manglesii",
    family: "Haemodoraceae",
    color: "#b41f2c",
    description:
      "Velvety crimson stalks and emerald claws.\nSix yellow anthers beneath a long green style.",
    detail:
      "A velvety crimson scape branches into a one-sided raceme of curved, ventrally split emerald-and-crimson perianths with six reflexed claw-like tepal lobes, six aligned yellow anthers, a long exserted style, developing crimson buds, and a basal equitant fan of sword-like strap leaves.",
  },
  {
    type: "trillium",
    name: "Great White Trillium",
    latin: "Trillium grandiflorum",
    family: "Melanthiaceae",
    color: "#f1eee3",
    description:
      "Ivory in three broad folds.\nA quiet whorl beneath the flower.",
    detail:
      "Three undulating white petals and three green sepals frame six stamens and three stigma branches above a single whorl of broad bracts.",
  },
  {
    type: "datura",
    name: "Devil’s Trumpet",
    latin: "Datura stramonium",
    family: "Solanaceae",
    color: "#eeeada",
    description:
      "A folded white trumpet.\nFive slender points open to the light.",
    detail:
      "A continuous upright plicate corolla opens above a toothed tubular calyx, included stamens and irregular foliage on a forked shoot.",
  },
  {
    type: "allium",
    name: "Giant Allium",
    latin: "Allium giganteum",
    family: "Amaryllidaceae",
    color: "#b994ca",
    description:
      "Lilac stars gather in a globe.\nA tall scape rises from fading straps.",
    detail:
      "Separate six-tepalled flowers, six stamens and real radial pedicels form a dense umbel above restrained senescent basal foliage.",
  },
  {
    type: "grevillea",
    name: "Rosemary Grevillea",
    latin: "Grevillea rosmarinifolia",
    family: "Proteaceae",
    color: "#d13958",
    description:
      "Crimson curls and cream tips.\nPaired flowers carry their pollen forward.",
    detail:
      "Four perianth segments curl from each curved style and lateral pollen presenter in compact paired clusters above narrow rolled leaves.",
  },
  {
    type: "calceolaria",
    name: "Yellow Slipperwort",
    latin: "Calceolaria integrifolia",
    family: "Calceolariaceae",
    color: "#e8c14b",
    description:
      "Small hoods over golden pouches.\nSoft folds hold a narrow doorway.",
    detail:
      "Hollow fused two-lipped corollas preserve inflated lower lips, small upper hoods and two stamens above opposite rugose foliage.",
  },
  {
    type: "gazania",
    name: "Gazania",
    latin: "Gazania rigens",
    family: "Asteraceae",
    color: "#e9a52b",
    description:
      "Golden rays with dark eyes.\nA warm disk above silver-backed leaves.",
    detail:
      "Sterile ligulate rays surround true disk florets above a fused involucre.",
  },
  {
    type: "salvia",
    name: "Scarlet Sage",
    latin: "Salvia splendens",
    family: "Lamiaceae",
    color: "#dc3d35",
    description:
      "Scarlet hoods on a rising spike.\nPersistent calyces hold their color.",
    detail:
      "Bilateral tubular flowers emerge from persistent calyces in whorls above opposite toothed leaves.",
  },
  {
    type: "nicotiana",
    name: "Flowering Tobacco",
    latin: "Nicotiana alata",
    family: "Solanaceae",
    color: "#e9e6d5",
    description:
      "White stars on slender tubes.\nFurled buds along a leafy shoot.",
    detail:
      "Continuous salverform corollas carry five lobes and included reproductive organs above decurrent leaves.",
  },
  {
    type: "lantana",
    name: "Lantana",
    latin: "Lantana camara",
    family: "Verbenaceae",
    color: "#df7653",
    description:
      "Small flowers gather in warm clusters.\nYellow, orange and pink beside rough leaves.",
    detail:
      "Asymmetric fused floral tubes form rounded heads on a woody opposite-leaved shoot. The colors illustrate authored age cohorts.",
  },
  {
    type: "echinacea",
    name: "Purple Coneflower",
    latin: "Echinacea purpurea",
    family: "Asteraceae",
    color: "#bd628e",
    description:
      "Rose rays below a raised cone.\nRust-colored points catch the light.",
    detail:
      "Drooping sterile rays surround a cone of true disk florets and pointed receptacular scales above coarse foliage.",
  },

  {
    type: "torenia",
    name: "Wishbone Flower",
    latin: "Torenia fournieri",
    family: "Linderniaceae",
    color: "#7770bb",
    description:
      "Violet lips and a yellow tongue.\nA quiet wishbone beneath the roof.",
    detail:
      "A hollow bilateral trumpet joins a broad upper lip to three rounded lower lobes above a five-winged calyx. Four paired unequal stamens and two stigma lamellae occupy its throat, above opposite toothed leaves.",
  },
  {
    type: "lobelia",
    name: "Lobelia",
    latin: "Lobelia erinus",
    family: "Campanulaceae",
    color: "#4867bd",
    description:
      "A blue fan on slender stalks.\nTwo small lobes above, three below.",
    detail:
      "Dorsally split fused corollas retain sealed cut walls and a broad three-lobed lower lip. A fused anther tube, two bearded tips and pale mouth bumps remain distinct above alternate broad lower and narrow upper leaves.",
  },
  {
    type: "pentas",
    name: "Pentas",
    latin: "Pentas lanceolata",
    family: "Rubiaceae",
    color: "#d95791",
    description:
      "Rose stars in a soft cluster.\nFine white hairs at every throat.",
    detail:
      "Five pointed fused lobes spread from a swollen hairy throat around included anthers and a long bifid style. Unequal hairy calyx lobes, petiolate opposite leaves and wiry stipules distinguish this cultivated long-styled study.",
  },
  {
    type: "ixora",
    name: "Ixora",
    latin: "Ixora coccinea",
    family: "Rubiaceae",
    color: "#eb4b31",
    description: "Scarlet stars.\nLong tubes gather above glossy leaves.",
    detail:
      "A branched terminal cyme carries slender four-lobed fused corollas, short throat anthers and bifid styles. Contorted young buds sit above leathery opposite leaves and pointed stipules.",
  },
  {
    type: "tuberose",
    name: "Tuberose",
    latin: "Agave amica",
    family: "Asparagaceae",
    color: "#eee7d7",
    description: "Ivory tubes, gently flaring.\nPaired along a slender scape.",
    detail:
      "Paired waxy flowers open upward along a scape above smooth basal strap leaves. Each bent continuous perianth has six flared lobes, six included stamens, three stigma divisions and an inferior ovary. This cultivated tuberose is also known as Polianthes tuberosa.",
  },
  {
    type: "fritillaria",
    name: "Crown Imperial",
    latin: "Fritillaria imperialis",
    family: "Liliaceae",
    color: "#d87435",
    description:
      "Ember bells beneath a green crown.\nA poised circle, hanging low.",
    detail:
      "Five hanging bells retain six separate thick tepals, pale basal nectaries and long reproductive organs. Narrow leaflike crown bracts rise above the flowers; broader wavy leaves form whorls below the bare peduncle.",
  },
  {
    type: "hollyhock",
    name: "Hollyhock",
    latin: "Alcea rosea",
    family: "Malvaceae",
    color: "#cb839d",
    description: "Five softly notched petals.\nA rose-pink column of bloom.",
    detail:
      "Single cup-shaped flowers rise along a leafy shoot. A seven-lobed epicalyx surrounds the separate calyx, while numerous upper-column anthers and fine style branches remain visible inside each flower.",
  },
  {
    type: "lupine",
    name: "Lupine",
    latin: "Lupinus polyphyllus",
    family: "Fabaceae",
    color: "#6663ac",
    description: "Violet banners in quiet tiers.\nA fan of green below.",
    detail:
      "An upright raceme carries bilateral banner, wing and enclosing keel petals around ten joined stamens and a brushy style. Eleven leaflets radiate from each shared petiole junction.",
  },
  {
    type: "impatiens",
    name: "Impatiens",
    latin: "Impatiens walleriana",
    family: "Balsaminaceae",
    color: "#e86f79",
    description: "Coral petals, softly paired.\nA slender spur behind.",
    detail:
      "One dorsal petal and two joined lateral pairs frame a small reproductive cap. A boat-shaped lower sepal continues into a long curved hollow spur above a succulent leafy shoot.",
  },
  {
    type: "hoya",
    name: "Hoya",
    latin: "Hoya carnosa",
    family: "Apocynaceae",
    color: "#eee1de",
    description: "Porcelain stars.\nA quiet constellation on a vine.",
    detail:
      "A convex umbel carries papillose five-lobed corollas and thick ridged coronas around enclosed reproductive organs. Fleshy opposite leaves follow a supported twining shoot.",
  },
  {
    type: "agapanthus",
    name: "Agapanthus",
    latin: "Agapanthus praecox",
    family: "Amaryllidaceae",
    color: "#828cdb",
    description: "A blue constellation.\nEvery stalk meets at the heart.",
    detail:
      "An umbel of blue six-lobed funnels spreads from one shared insertion. Fine individual stalks hold each flower and bud above arching strap leaves.",
  },
  {
    type: "canna",
    name: "Canna",
    latin: "Canna indica",
    family: "Cannaceae",
    color: "#d93a24",
    description: "Red ribbons in summer.\nBroad leaves beneath.",
    detail:
      "Narrow true petals sit beneath petaloid staminodes and a reflexed lip. A single fertile half-stamen and flat style distinguish each asymmetric Canna flower, above broad sheathing leaves.",
  },
  {
    type: "amaryllis",
    name: "Amaryllis",
    latin: "Hippeastrum puniceum",
    family: "Amaryllidaceae",
    color: "#e06c43",
    description: "Orange trumpets, held high.\nA bright promise.",
    detail:
      "Two broad Hippeastrum trumpets rise beside a younger bud. Six arched stamens and a branching stigma emerge from each short fused tube, above smooth strap leaves.",
  },
  {
    type: "hyacinth",
    name: "Hyacinth",
    latin: "Hyacinthus orientalis",
    family: "Asparagaceae",
    color: "#df99b0",
    description: "Fragrant spring.\nPink around a green spire.",
    detail:
      "Thick, six-lobed flowers gather around a stout scape. Their recurved waxy tips reveal included stamens, above a fan of fleshy keeled leaves.",
  },
  {
    type: "scabiosa",
    name: "Pincushion Flower",
    latin: "Scabiosa columbaria",
    family: "Caprifoliaceae",
    color: "#a193c9",
    description: "A lilac pincushion.\nTiny flowers, raised anthers.",
    detail:
      "Unequal five-lobed marginal flowers surround smaller central florets. Four protruding stamens per flower form a lilac pincushion, above opposite divided leaves.",
  },
  {
    type: "bottlebrush",
    name: "Crimson Bottlebrush",
    latin: "Melaleuca citrina",
    family: "Myrtaceae",
    color: "#c82e3c",
    description: "Fine red threads.\nThe quiet of a woody shoot.",
    detail:
      "Rows of tiny true flowers surround a woody shoot. Long red stamens and dark anthers form the brush, with small petals at their bases and narrow stiff leaves beyond.",
  },
  {
    type: "wisteria",
    name: "Chinese Wisteria",
    latin: "Wisteria sinensis",
    family: "Fabaceae",
    color: "#a08acb",
    description: "Violet rain.\nA curtain of flowers.",
    detail:
      "Sixteen pea-shaped flowers hang from a curved raceme beside pinnate foliage. Banners, wings and paired keels surround enclosed organs; the woody shoot twines around its support.",
  },
  {
    type: "bluebell",
    name: "English Bluebell",
    latin: "Hyacinthoides non-scripta",
    family: "Asparagaceae",
    color: "#4b53b7",
    description: "Blue bells, quietly bowed.\nAn arch above the leaves.",
    detail:
      "A one-sided raceme carries nodding blue bells with six recurved tips and white pollen. Narrow basal leaves frame the curved scape and its younger terminal buds.",
  },
  {
    type: "african-violet",
    name: "African Violet",
    latin: "Streptocarpus ionanthus",
    family: "Gesneriaceae",
    color: "#7865b8",
    description: "Violet above velvet.\nA quiet circle of leaves.",
    detail:
      "Short, five-lobed flowers rise above a thick hairy rosette. Two joined yellow anthers and a lateral style sit within each bilateral corolla, beside younger furled buds.",
  },
  {
    type: "pansy",
    name: "Pansy",
    latin: "Viola tricolor",
    family: "Violaceae",
    color: "#e3b846",
    description: "Three colors, one face.\nA small garden conversation.",
    detail:
      "Three wild pansy flowers display unequal violet, ivory and yellow petals with dark nectar guides. Each lower petal carries a hidden spur, above crenate leaves and divided stipules.",
  },
  {
    type: "fuchsia",
    name: "Hardy Fuchsia",
    latin: "Fuchsia magellanica",
    family: "Onagraceae",
    color: "#c42b59",
    description: "Crimson, suspended.\nViolet beneath the bell.",
    detail:
      "Pendant flowers hang from a fine woody shoot. Four crimson sepals spread around overlapping purple petals, with paired tiers of stamens and a long, rose-colored style.",
  },
  {
    type: "morning-glory",
    name: "Morning Glory",
    latin: "Ipomoea purpurea",
    family: "Convolvulaceae",
    color: "#7650af",
    description: "A trumpet for the morning.\nViolet folds, an ivory heart.",
    detail:
      "A continuous, pleated corolla opens above a twining shoot. Pale included stamens, dark midpetaline bands and heart-shaped leaves distinguish this morning glory.",
  },
  {
    type: "passionflower",
    name: "Blue Passionflower",
    latin: "Passiflora caerulea",
    family: "Passifloraceae",
    color: "#6262ba",
    description: "Fine threads of blue.\nA world within a flower.",
    detail:
      "A banded filament corona surrounds raised anthers and three spreading styles, above a climbing shoot with deeply lobed leaves.",
  },
  {
    type: "bird-of-paradise",
    name: "Bird of Paradise",
    latin: "Strelitzia reginae",
    family: "Strelitziaceae",
    color: "#e98720",
    description: "A bright crest.\nPoised for flight.",
    detail:
      "Orange sepals and blue petals emerge in sequence from a substantial boat-shaped bract.",
  },
  {
    type: "bleeding-heart",
    name: "Bleeding Heart",
    latin: "Lamprocapnos spectabilis",
    family: "Papaveraceae",
    color: "#d45380",
    description: "Small suspended hearts.\nAn arch of spring.",
    detail:
      "Pendant pink pouches and pale inner petals hang from an arching flower stalk.",
  },
  {
    type: "columbine",
    name: "Columbine",
    latin: "Aquilegia canadensis",
    family: "Ranunculaceae",
    color: "#c95143",
    description: "A downward glance.\nFive hidden wells.",
    detail:
      "Nodding red sepals frame yellow petal cups, long nectar spurs and projecting stamens.",
  },
  {
    type: "anthurium",
    name: "Anthurium",
    latin: "Anthurium andraeanum",
    family: "Araceae",
    color: "#b5273b",
    description: "A lacquered heart.\nQuietly luminous.",
    detail:
      "A waxy crimson spathe backs a gently tapered spadix, its tiny flowers individually modeled.",
  },
  {
    type: "calla-lily",
    name: "Calla Lily",
    latin: "Zantedeschia aethiopica",
    family: "Araceae",
    color: "#f5eee1",
    description: "Ivory, unfurling.\nOne continuous curve.",
    detail:
      "A rolled, thick-walled spathe opens around a yellow spadix of tiny flowers.",
  },
  {
    type: "iris",
    name: "Bearded Iris",
    latin: "Iris \u00d7 germanica",
    family: "Iridaceae",
    color: "#6f419b",
    description: "Three rise. Three fall.\nA violet architecture.",
    detail:
      "Upright standards shelter the center while broad falls curl beneath golden beards.",
  },
  {
    type: "daffodil",
    name: "Daffodil",
    latin: "Narcissus pseudonarcissus",
    family: "Amaryllidaceae",
    color: "#eed36f",
    description: "A trumpet of light.\nThe first warmth.",
    detail:
      "Six golden tepals frame a hollow, softly fluted corona and sheltered stamens.",
  },
  {
    type: "poppy",
    name: "Red Poppy",
    latin: "Papaver rhoeas",
    family: "Papaveraceae",
    color: "#c93131",
    description: "Paper-thin folds.\nA vivid moment.",
    detail:
      "Four crinkled petals surround dark anthers and a radiating stigma disk.",
  },
  {
    type: "rose",
    name: "Rose",
    latin: "Rosa × hybrida",
    color: PETAL_PALETTES["rose"].body,
    family: "Rosaceae",
    description: "A quiet unfolding.\nA thousand little curves.",
    detail: "Soft, overlapping petals spiral around a tightly furled heart.",
  },
  {
    type: "lotus",
    name: "Lotus",
    latin: "Nelumbo nucifera",
    color: PETAL_PALETTES["lotus"].body,
    family: "Nelumbonaceae",
    description: "From still water,\nsomething extraordinary.",
    detail:
      "Waxy petals surround a golden-green heart and a halo of fine stamens.",
  },
  {
    type: "marigold",
    name: "Marigold",
    latin: "Tagetes erecta",
    color: PETAL_PALETTES["marigold"].body,
    family: "Asteraceae",
    description: "Sunlight, gathered\ninto a single bloom.",
    detail: "Hundreds of ruffled florets make a dense, warmly colored crown.",
  },
  {
    type: "sunflower",
    name: "Sunflower",
    latin: "Helianthus annuus",
    color: PETAL_PALETTES["sunflower"].body,
    family: "Asteraceae",
    description: "Always turning\ntoward the light.",
    detail:
      "Golden rays surround a disk of seeds arranged in interlacing spirals.",
  },
  {
    type: "tulip",
    name: "Tulip",
    latin: "Tulipa gesneriana",
    color: PETAL_PALETTES["tulip"].body,
    family: "Liliaceae",
    description: "The simplest form.\nAn elegant beginning.",
    detail: "Six smooth tepals rise into an upright, gently opening cup.",
  },
  {
    type: "lily",
    name: "Lily",
    latin: "Lilium orientalis",
    color: PETAL_PALETTES["lily"].body,
    family: "Liliaceae",
    description: "A graceful arc.\nAn open invitation.",
    detail:
      "Six recurved, freckled tepals reveal long filaments and copper anthers.",
  },
  {
    type: "jasmine",
    name: "Jasmine",
    latin: "Jasminum officinale",
    color: PETAL_PALETTES["jasmine"].body,
    family: "Oleaceae",
    description: "Small stars,\nsoftly gathered.",
    detail: "Delicate five-pointed blossoms open together on slender branches.",
  },
  {
    type: "orchid",
    name: "Orchid",
    latin: "Phalaenopsis amabilis",
    color: PETAL_PALETTES["orchid"].body,
    family: "Orchidaceae",
    description: "An unexpected form.\nPerfectly its own.",
    detail: "Broad lateral petals, three sepals, and a sculptural central lip.",
  },
  {
    type: "hibiscus",
    name: "Hibiscus",
    latin: "Hibiscus rosa-sinensis",
    color: PETAL_PALETTES["hibiscus"].body,
    family: "Malvaceae",
    description: "A little wild.\nEntirely alive.",
    detail:
      "Five rippling petals open around a long, pollen-tipped staminal column.",
  },
  {
    type: "dahlia",
    name: "Dahlia",
    latin: "Dahlia pinnata",
    color: PETAL_PALETTES["dahlia"].body,
    family: "Asteraceae",
    description: "Order and wonder,\npetal after petal.",
    detail:
      "Concentric whorls of cupped petals form an intricate geometric bloom.",
  },
  {
    type: "peony",
    name: "Peony",
    latin: "Paeonia lactiflora",
    color: PETAL_PALETTES["peony"].body,
    family: "Paeoniaceae",
    description: "Softness,\nwithout an edge.",
    detail:
      "Broad outer petals surround an abundant, irregularly folded heart.",
  },
  {
    type: "lavender",
    name: "Lavender",
    latin: "Lavandula angustifolia",
    color: PETAL_PALETTES["lavender"].body,
    family: "Lamiaceae",
    description: "A slower rhythm.\nA gentler kind of purple.",
    detail:
      "Tiny tubular flowers cluster in tiers along slender aromatic spikes.",
  },
  {
    type: "chrysanthemum",
    name: "Chrysanthemum",
    latin: "Chrysanthemum morifolium",
    color: PETAL_PALETTES["chrysanthemum"].body,
    family: "Asteraceae",
    description: "A hundred gestures.\nOne delicate whole.",
    detail: "Narrow curling florets radiate from a dense, rounded center.",
  },
  {
    type: "daisy",
    name: "Daisy",
    latin: "Leucanthemum vulgare",
    color: PETAL_PALETTES["daisy"].body,
    family: "Asteraceae",
    description: "An everyday\nlittle wonder.",
    detail: "Slender ivory ray florets encircle a raised golden central disk.",
  },
  {
    type: "cherry-blossom",
    name: "Cherry Blossom",
    latin: "Prunus serrulata",
    color: PETAL_PALETTES["cherry-blossom"].body,
    family: "Rosaceae",
    description: "Here for a moment.\nRemembered for longer.",
    detail:
      "Five softly notched petals open around a delicate spray of stamens.",
  },
];

FLOWERS.push({
  type: "carnation",
  name: "Carnation",
  latin: "Dianthus caryophyllus",
  family: "Caryophyllaceae",
  color: PETAL_PALETTES.carnation.body,
  description: "Fringes of pink.\nA thousand small folds.",
  detail:
    "A cultivated double bloom opens above a cylindrical calyx and opposite narrow leaves.",
});
FLOWERS.push({
  type: "plumeria",
  name: "Plumeria",
  latin: "Plumeria rubra",
  family: "Apocynaceae",
  color: PETAL_PALETTES.plumeria.body,
  description: "Ivory and warm gold.\nA quiet spiral.",
  detail:
    "Five waxy overlapping lobes unfurl above a fused throat on thick succulent branches.",
});
FLOWERS.push({
  type: "foxglove",
  name: "Foxglove",
  latin: "Digitalis purpurea",
  family: "Plantaginaceae",
  color: PETAL_PALETTES.foxglove.body,
  description: "A rising hush.\nBells facing the light.",
  detail:
    "A one-sided raceme opens from bottom to top, revealing spotted, softly hairy bell interiors.",
});
FLOWERS.push({
  type: "sweet-pea",
  name: "Sweet Pea",
  latin: "Lathyrus odoratus",
  family: "Fabaceae",
  color: PETAL_PALETTES["sweet-pea"].body,
  description: "Wings in violet.\nHeld by a climbing thread.",
  detail:
    "Three bilateral flowers lift broad banners above paired wings and an enclosing keel; tendrils brace the winged shoot.",
});
FLOWERS.push({
  type: "bougainvillea",
  name: "Bougainvillea",
  latin: "Bougainvillea glabra",
  family: "Nyctaginaceae",
  color: PETAL_PALETTES.bougainvillea.body,
  description: "Paper-thin magenta.\nTiny flowers held within.",
  detail:
    "Three-bract cymes surround small cream-mouthed floral tubes on a thorny woody shoot.",
});
FLOWERS.push({
  name: "Cyclamen",
  latin: "Cyclamen persicum",
  family: "Primulaceae",
  description: "A pale twist.\nSilver leaves beneath.",
  detail:
    "Five swept-back corolla lobes surround a darker nodding mouth. Separate curved stalks rise from a basal crown above fleshy, silver-zoned leaves.",
  type: "cyclamen",
  color: "#f1d9df",
});
FLOWERS.push({
  name: "Snapdragon",
  latin: "Antirrhinum majus",
  family: "Plantaginaceae",
  description: "A closed mouth.\nA soft invitation.",
  detail:
    "Bilateral corollas open in sequence along a narrow-leaved shoot. Pointer contact or the pulse control depresses the lower palate, which returns when released.",
  type: "snapdragon",
  color: "#dd737e",
});
FLOWERS.push({
  name: "Hardy Begonia",
  latin: "Begonia grandis",
  family: "Begoniaceae",
  description: "Unequal leaves.\nTwo kinds of bloom.",
  detail:
    "Forked pendant cymes carry four-tepalled male flowers with golden stamens and three-tepalled female flowers with unequal ovary wings. Asymmetric leaves reveal reddish undersides and veins.",
  type: "hardy-begonia",
  color: "#e8a2b4",
});
FLOWERS.push({
  name: "Lacecap Hydrangea",
  latin: "Hydrangea macrophylla",
  family: "Hydrangeaceae",
  description: "A rim of lavender.\nTiny flowers within.",
  detail:
    "Broad showy sepals frame a flat lacecap of small fertile flowers, each with petals, stamens and styles. Opposite serrated leaves grow along a firm woody shoot.",
  type: "hydrangea",
  color: "#a5a9de",
});
FLOWERS.push({
  name: "King Protea",
  latin: "Protea cynaroides",
  family: "Proteaceae",
  description: "A crown of bracts.\nA hundred finer flowers.",
  detail:
    "Substantial pink and cream bracts surround a dense head of true florets, each with a perianth and pollen-presenting style. A thick woody shoot carries glossy leathery leaves.",
  type: "king-protea",
  color: "#ddb0b5",
});
FLOWERS.push({
  type: "hellebore",
  name: "Hellebore",
  latin: "Helleborus orientalis",
  family: "Ranunculaceae",
  color: PETAL_PALETTES.hellebore.body,
  description: "Winter, held in green.\nSmall cups of nectar.",
  detail:
    "Five substantial sepals surround tubular nectar-bearing petals, numerous stamens and pale green carpels. Nodding flowers rise above leathery, seven-leaflet basal foliage.",
});
FLOWERS.push({
  name: "Primrose",
  latin: "Primula vulgaris",
  family: "Primulaceae",
  description: "Pale yellow, opening.\nA small eye of gold.",
  detail:
    "Continuous five-lobed corollas rise on separate basal stalks above a wrinkled leaf rosette. This long-styled pin form places its stigma at the mouth and the five anthers lower inside the tube.",
  type: "primrose",
  color: "#eee3a6",
});
FLOWERS.push({
  name: "Petunia",
  latin: "Petunia axillaris",
  family: "Solanaceae",
  description: "White, drawn from green.\nA long quiet trumpet.",
  detail:
    "White five-lobed corollas unfurl above long narrow tubes. Five unequal stamens and a small stigma remain inside, while leafy calyx lobes and glandular foliage support the branched shoot.",
  type: "petunia",
  color: "#e8e5d5",
});
FLOWERS.push({
  name: "Lily of the Valley",
  latin: "Convallaria majalis",
  family: "Asparagaceae",
  description: "White bells, suspended.\nA gentle arc of spring.",
  detail:
    "An arching one-sided raceme carries continuous white bells with six turned-back rim teeth and six included stamens. Two broad parallel-veined leaves rise from the base; younger bells remain furled near the tip.",
  type: "lily-of-the-valley",
  color: "#e7e8de",
});
FLOWERS.push({
  name: "Snowdrop",
  latin: "Galanthus nivalis",
  family: "Amaryllidaceae",
  description: "Six ivory segments.\nA small mark of green.",
  detail:
    "Each curved scape carries one nodding flower, with three long outer tepals and three shorter, green-marked inner segments. Included stamens sit beneath the ovary, above paired blue-green basal leaves.",
  type: "snowdrop",
  color: "#e7e9df",
});
FLOWERS.push({
  name: "Gladiolus",
  latin: "Gladiolus communis",
  family: "Iridaceae",
  description: "Six unequal segments.\nA rising stroke of purple.",
  detail:
    "A two-ranked spike opens from below, with curved floral tubes, six unequal tepals and white guides on the three outer segments. Three unilateral stamens sit beneath the hooded upper tepal, above firm sword-shaped foliage.",
  type: "gladiolus",
  color: "#b75d98",
});
FLOWERS.push({
  name: "Delphinium",
  latin: "Delphinium elatum",
  family: "Ranunculaceae",
  description: "Blue sepals, ascending.\nA small hidden spur.",
  detail:
    "Five petaloid sepals frame four smaller inner petals; the dorsal sepal extends into a hollow nectar spur. Pale beards lift from the lower petals, while deeply divided continuous leaves grow along the upright raceme.",
  type: "delphinium",
  color: "#577fcc",
});
FLOWERS.push({
  name: "Alstroemeria",
  latin: "Alstroemeria aurea",
  family: "Alstroemeriaceae",
  description: "Orange and dark flecks.\nLeaves turned toward light.",
  detail:
    "Six unequal free tepals open in a branched cyme, with dark marks on the upper two inner segments. Six stamens and three style branches rise above an inferior ovary, while alternate leaves twist over at their bases.",
  type: "alstroemeria",
  color: "#e7a75c",
});
FLOWERS.push({
  name: "Gerbera",
  latin: "Gerbera jamesonii",
  family: "Asteraceae",
  description: "Long rays of orange.\nMany smaller flowers within.",
  detail:
    "A leafless scape lifts an inflorescence of long female rays, shorter inner rays and bilateral bisexual disk florets. Three-toothed outer lips and paired inner limbs surround real reproductive organs above deeply lobed basal leaves.",
  type: "gerbera",
  color: "#df745b",
});
FLOWERS.push({
  name: "Zinnia",
  latin: "Zinnia elegans",
  family: "Asteraceae",
  description: "Magenta rays, layered.\nGolden stars within.",
  detail:
    "An authored semi-double head surrounds true five-lobed golden disk florets with layered female rays and overlapping involucral bracts. Rough, opposite leaves clasp the stem and carry veins radiating from their bases.",
  type: "zinnia",
  color: "#b96188",
});
FLOWERS.push({
  type: "ranunculus",
  name: "Ranunculus",
  latin: "Ranunculus asiaticus",
  family: "Ranunculaceae",
  color: PETAL_PALETTES.ranunculus.body,
  description: "Apricot petals unfold into a close-packed cup.",
  detail:
    "A cultivated double form with nested curved petals, five protective sepals and finely divided green foliage.",
});
FLOWERS.push({
  type: "anemone",
  name: "Anemone",
  latin: "Anemone coronaria",
  family: "Ranunculaceae",
  description: "Violet sepals surround a dark, finely textured heart.",
  detail:
    "A single poppy anemone with petaloid sepals, many stamens, individual carpels and a leafy involucre above divided basal foliage.",
  color: PETAL_PALETTES.anemone.body,
});
FLOWERS.push({
  type: "crocus",
  name: "Crocus",
  latin: "Crocus vernus",
  family: "Iridaceae",
  description: "Violet cups rise among fine, silver-striped leaves.",
  detail:
    "Six tepals surround three yellow stamens and three orange stigma branches above long basal tubes and narrow leaves.",
  color: PETAL_PALETTES.crocus.body,
});
FLOWERS.push({
  type: "freesia",
  name: "Freesia",
  latin: "Freesia refracta",
  family: "Iridaceae",
  description: "Cream funnels follow the bend of a delicate flowering spike.",
  detail:
    "Fleshy six-lobed flowers with yellow lower guides, three stamens and bifid style branches rise above a stiff fan of sword-shaped leaves.",
  color: PETAL_PALETTES.freesia.body,
});
FLOWERS.push({
  type: "lisianthus",
  name: "Lisianthus",
  latin: "Eustoma russellianum",
  family: "Gentianaceae",
  description: "Lavender cups unfold above waxy, blue-green leaves.",
  detail:
    "A single-flowered prairie gentian with five overlapping lobes, short fused corolla bases, five stamens and paired stigma lobes on a branching cyme.",
  color: PETAL_PALETTES.lisianthus.body,
});
FLOWERS.push({
  type: "camellia",
  name: "Camellia",
  latin: "Camellia japonica",
  family: "Theaceae",
  description: "Rose-pink petals frame a bright crown of stamens.",
  detail:
    "A single Japanese camellia with fused inner petal and filament bases, protective scales and glossy serrulate leaves on a woody shoot.",
  color: PETAL_PALETTES.camellia.body,
});
FLOWERS.push({
  type: "magnolia",
  name: "Magnolia",
  latin: "Magnolia grandiflora",
  family: "Magnoliaceae",
  description: "Substantial ivory tepals open around a spiral floral column.",
  detail:
    "A southern magnolia flower with an elongated receptacle, numerous stamens and individual carpels above glossy, rusty-backed leaves on a stout woody shoot.",
  color: PETAL_PALETTES.magnolia.body,
});
FLOWERS.push({
  type: "gardenia",
  name: "Gardenia",
  latin: "Gardenia jasminoides",
  family: "Rubiaceae",
  description: "Ivory pinwheel lobes unfold above dark, glossy foliage.",
  detail:
    "A single gardenia with a long fused tube, six overlapping lobes, included anthers and an inferior ovary above opposite leaves and pointed stipules.",
  color: PETAL_PALETTES.gardenia.body,
});
FLOWERS.push({
  type: "nasturtium",
  name: "Nasturtium",
  latin: "Tropaeolum majus",
  family: "Tropaeolaceae",
  description: "Orange bilateral flowers lean above rounded, veined leaves.",
  detail:
    "Upper guide petals and fringed lower claws surround eight stamens, with a hollow dorsal calyx spur and leaves attached at interior hubs.",
  color: PETAL_PALETTES.nasturtium.body,
});
FLOWERS.push({
  type: "cosmos",
  name: "Cosmos",
  latin: "Cosmos bipinnatus",
  family: "Asteraceae",
  description:
    "Eight pink rays float around a golden constellation of florets.",
  detail:
    "Neuter ray flowers and true five-lobed bisexual disk florets sit above two ranks of bracts and opposite, finely divided foliage.",
  color: PETAL_PALETTES.cosmos.body,
});
FLOWERS.push({
  type: "nigella",
  name: "Love-in-a-Mist",
  latin: "Nigella damascena",
  family: "Ranunculaceae",
  description:
    "Sky-blue stars floating in green mist.\nA horned pod and twisting styles.",
  detail:
    "Five clawed sky-blue petaloid sepals open above a lacy collar of finely dissected involucral bracts, eight two-lipped nectar petals with pseudonectaries, spiraled stamens, and a swollen five-carpellate capsule crowned with twisting styles.",
  color: PETAL_PALETTES.nigella.body,
});
FLOWERS.push({
  type: "bat-flower",
  name: "Black Bat Flower",
  latin: "Tacca chantrieri",
  family: "Dioscoreaceae",
  description:
    "Dark winged bracts outspread.\nLong whiskers cascade below nodding bells.",
  detail:
    "Two broad purple-black winged inner bracts and two upright outer bracts frame a nodding umbel of six-parted dark flowers on curved pedicels, with cascading filiform bracteoles, six hooded stamens, a tri-lobed stigma and glossy plicate basal leaves.",
  color: PETAL_PALETTES["bat-flower"].body,
});
FLOWERS.sort(
  (a, b) => FLOWER_TYPES.indexOf(a.type) - FLOWER_TYPES.indexOf(b.type),
);

export function getFlower(type: FlowerType): FlowerInfo {
  return FLOWERS.find((flower) => flower.type === type)!;
}

export function isFlowerType(value: unknown): value is FlowerType {
  return (
    typeof value === "string" && FLOWER_TYPES.includes(value as FlowerType)
  );
}
