import { jadeVineStructure } from "../../components/flowers/jade-vine/JadeVine";
import { borageStructure } from "../../components/flowers/borage/Borage";
import { gloriosaStructure } from "../../components/flowers/gloriosa/Gloriosa";
import { kangarooPawStructure } from "../../components/flowers/kangaroo-paw/KangarooPaw";
import { nigellaStructure } from "../../components/flowers/nigella/Nigella";
import { batFlowerStructure } from "../../components/flowers/bat-flower/BatFlower";
import { trilliumStructure } from "../../components/flowers/trillium/Trillium";
import { daturaStructure } from "../../components/flowers/datura/Datura";
import { alliumStructure } from "../../components/flowers/allium/Allium";
import { grevilleaStructure } from "../../components/flowers/grevillea/Grevillea";
import { calceolariaStructure } from "../../components/flowers/calceolaria/Calceolaria";
import { gazaniaStructure } from "../../components/flowers/gazania/Gazania";
import { salviaStructure } from "../../components/flowers/salvia/Salvia";
import { nicotianaStructure } from "../../components/flowers/nicotiana/Nicotiana";
import { lantanaStructure } from "../../components/flowers/lantana/Lantana";
import { echinaceaStructure } from "../../components/flowers/echinacea/Echinacea";
import { fuchsiaStructure } from "../../components/flowers/fuchsia/Fuchsia";
import { carnationStructure } from "../../components/flowers/carnation/Carnation";
import { plumeriaStructure } from "../../components/flowers/plumeria/Plumeria";
import { foxgloveStructure } from "../../components/flowers/foxglove/Foxglove";
import { sweetPeaStructure } from "../../components/flowers/sweet-pea/SweetPea";
import { bougainvilleaStructure } from "../../components/flowers/bougainvillea/Bougainvillea";
import { birdOfParadiseStructure } from "../../components/flowers/bird-of-paradise/BirdOfParadise";
import { bleedingHeartStructure } from "../../components/flowers/bleeding-heart/BleedingHeart";
import { columbineStructure } from "../../components/flowers/columbine/Columbine";
import { anthuriumStructure } from "../../components/flowers/anthurium/Anthurium";
import { callaLilyStructure } from "../../components/flowers/calla-lily/CallaLily";
import { irisStructure } from "../../components/flowers/iris/Iris";
import { daffodilStructure } from "../../components/flowers/daffodil/Daffodil";
import { poppyStructure } from "../../components/flowers/poppy/Poppy";
import { roseStructure } from "../../components/flowers/rose/roseStructure";
import { lotusStructure } from "../../components/flowers/lotus/Lotus";
import { marigoldStructure } from "../../components/flowers/marigold/Marigold";
import { sunflowerStructure } from "../../components/flowers/sunflower/Sunflower";
import { tulipStructure } from "../../components/flowers/tulip/Tulip";
import { lilyStructure } from "../../components/flowers/lily/Lily";
import { jasmineStructure } from "../../components/flowers/jasmine/Jasmine";
import { orchidStructure } from "../../components/flowers/orchid/Orchid";
import { hibiscusStructure } from "../../components/flowers/hibiscus/Hibiscus";
import { dahliaStructure } from "../../components/flowers/dahlia/Dahlia";
import { peonyStructure } from "../../components/flowers/peony/Peony";
import { lavenderStructure } from "../../components/flowers/lavender/Lavender";
import { chrysanthemumStructure } from "../../components/flowers/chrysanthemum/Chrysanthemum";
import { daisyStructure } from "../../components/flowers/daisy/Daisy";
import { cherryBlossomStructure } from "../../components/flowers/cherry-blossom/CherryBlossom";
import type { FlowerStructure, FlowerType } from "./types";
import { passionflowerStructure } from "../../components/flowers/passionflower/Passionflower";
import { morningGloryStructure } from "../../components/flowers/morning-glory/MorningGlory";

import { cyclamenStructure } from "../../components/flowers/cyclamen/Cyclamen";

import { snapdragonStructure } from "../../components/flowers/snapdragon/Snapdragon";

import { hardyBegoniaStructure } from "../../components/flowers/hardy-begonia/HardyBegonia";

import { hydrangeaStructure } from "../../components/flowers/hydrangea/Hydrangea";

import { kingProteaStructure } from "../../components/flowers/king-protea/KingProtea";
import { helleboreStructure } from "../../components/flowers/hellebore/Hellebore";

import { primroseStructure } from "../../components/flowers/primrose/Primrose";

import { petuniaStructure } from "../../components/flowers/petunia/Petunia";

import { lilyOfTheValleyStructure } from "../../components/flowers/lily-of-the-valley/LilyOfTheValley";

import { snowdropStructure } from "../../components/flowers/snowdrop/Snowdrop";

import { gladiolusStructure } from "../../components/flowers/gladiolus/Gladiolus";

import { delphiniumStructure } from "../../components/flowers/delphinium/Delphinium";

import { alstroemeriaStructure } from "../../components/flowers/alstroemeria/Alstroemeria";

import { gerberaStructure } from "../../components/flowers/gerbera/Gerbera";

import { zinniaStructure } from "../../components/flowers/zinnia/Zinnia";

import { anemoneStructure } from "../../components/flowers/anemone/Anemone";
import { crocusStructure } from "../../components/flowers/crocus/Crocus";
import { freesiaStructure } from "../../components/flowers/freesia/Freesia";
import { lisianthusStructure } from "../../components/flowers/lisianthus/Lisianthus";
import { camelliaStructure } from "../../components/flowers/camellia/Camellia";
import { magnoliaStructure } from "../../components/flowers/magnolia/Magnolia";
import { gardeniaStructure } from "../../components/flowers/gardenia/Gardenia";
import { nasturtiumStructure } from "../../components/flowers/nasturtium/Nasturtium";
import { cosmosStructure } from "../../components/flowers/cosmos/Cosmos";
import { ranunculusStructure } from "../../components/flowers/ranunculus/Ranunculus";
import { pansyStructure } from "../../components/flowers/pansy/Pansy";
import { africanVioletStructure } from "../../components/flowers/african-violet/AfricanViolet";
import { bluebellStructure } from "../../components/flowers/bluebell/Bluebell";
import { wisteriaStructure } from "../../components/flowers/wisteria/Wisteria";
import { bottlebrushStructure } from "../../components/flowers/bottlebrush/Bottlebrush";
import { scabiosaStructure } from "../../components/flowers/scabiosa/Scabiosa";
import { hyacinthStructure } from "../../components/flowers/hyacinth/Hyacinth";
import { amaryllisStructure } from "../../components/flowers/amaryllis/Amaryllis";
import { cannaStructure } from "../../components/flowers/canna/Canna";
import { agapanthusStructure } from "../../components/flowers/agapanthus/Agapanthus";
import { hoyaStructure } from "../../components/flowers/hoya/Hoya";
import { impatiensStructure } from "../../components/flowers/impatiens/Impatiens";
import { lupineStructure } from "../../components/flowers/lupine/Lupine";
import { hollyhockStructure } from "../../components/flowers/hollyhock/Hollyhock";
import { fritillariaStructure } from "../../components/flowers/fritillaria/Fritillaria";
import { tuberoseStructure } from "../../components/flowers/tuberose/Tuberose";
import { ixoraStructure } from "../../components/flowers/ixora/Ixora";
import { pentasStructure } from "../../components/flowers/pentas/Pentas";
import { lobeliaStructure } from "../../components/flowers/lobelia/Lobelia";
import { toreniaStructure } from "../../components/flowers/torenia/Torenia";

/** Authored anatomy shared by planting layout and geometry verification. */
export const FLOWER_STRUCTURES: Record<FlowerType, FlowerStructure> = {
  "jade-vine": jadeVineStructure,
  borage: borageStructure,
  gloriosa: gloriosaStructure,
  "kangaroo-paw": kangarooPawStructure,
  nigella: nigellaStructure,
  trillium: trilliumStructure,
  datura: daturaStructure,
  allium: alliumStructure,
  grevillea: grevilleaStructure,
  calceolaria: calceolariaStructure,
  gazania: gazaniaStructure,
  salvia: salviaStructure,
  nicotiana: nicotianaStructure,
  lantana: lantanaStructure,
  echinacea: echinaceaStructure,
  torenia: toreniaStructure,
  lobelia: lobeliaStructure,
  "bat-flower": batFlowerStructure,
  pentas: pentasStructure,
  ixora: ixoraStructure,
  tuberose: tuberoseStructure,
  fritillaria: fritillariaStructure,
  hollyhock: hollyhockStructure,
  lupine: lupineStructure,
  impatiens: impatiensStructure,
  hoya: hoyaStructure,
  agapanthus: agapanthusStructure,
  canna: cannaStructure,
  amaryllis: amaryllisStructure,
  hyacinth: hyacinthStructure,
  scabiosa: scabiosaStructure,
  bottlebrush: bottlebrushStructure,
  wisteria: wisteriaStructure,
  bluebell: bluebellStructure,
  "african-violet": africanVioletStructure,
  pansy: pansyStructure,
  cosmos: cosmosStructure,
  nasturtium: nasturtiumStructure,
  gardenia: gardeniaStructure,
  magnolia: magnoliaStructure,
  camellia: camelliaStructure,
  lisianthus: lisianthusStructure,
  freesia: freesiaStructure,
  crocus: crocusStructure,
  anemone: anemoneStructure,
  ranunculus: ranunculusStructure,
  zinnia: zinniaStructure,
  gerbera: gerberaStructure,
  alstroemeria: alstroemeriaStructure,
  delphinium: delphiniumStructure,
  gladiolus: gladiolusStructure,
  snowdrop: snowdropStructure,
  "lily-of-the-valley": lilyOfTheValleyStructure,
  petunia: petuniaStructure,
  primrose: primroseStructure,
  hellebore: helleboreStructure,
  "king-protea": kingProteaStructure,
  hydrangea: hydrangeaStructure,
  "hardy-begonia": hardyBegoniaStructure,
  snapdragon: snapdragonStructure,
  cyclamen: cyclamenStructure,
  bougainvillea: bougainvilleaStructure,
  "sweet-pea": sweetPeaStructure,
  foxglove: foxgloveStructure,
  plumeria: plumeriaStructure,
  carnation: carnationStructure,
  fuchsia: fuchsiaStructure,
  "morning-glory": morningGloryStructure,
  passionflower: passionflowerStructure,
  "bird-of-paradise": birdOfParadiseStructure,
  "bleeding-heart": bleedingHeartStructure,
  columbine: columbineStructure,
  anthurium: anthuriumStructure,
  "calla-lily": callaLilyStructure,
  iris: irisStructure,
  daffodil: daffodilStructure,
  poppy: poppyStructure,
  rose: roseStructure,
  lotus: lotusStructure,
  marigold: marigoldStructure,
  sunflower: sunflowerStructure,
  tulip: tulipStructure,
  lily: lilyStructure,
  jasmine: jasmineStructure,
  orchid: orchidStructure,
  hibiscus: hibiscusStructure,
  dahlia: dahliaStructure,
  peony: peonyStructure,
  lavender: lavenderStructure,
  chrysanthemum: chrysanthemumStructure,
  daisy: daisyStructure,
  "cherry-blossom": cherryBlossomStructure,
};
