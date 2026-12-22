// 256 words, so one random byte picks one with no bias.
const words =
  `acorn agate alder almond amber anchor apple apron arbor arrow aspen atlas autumn badge baker bamboo banjo barley basil basin beacon beaver bench berry birch bison blossom bonfire border bottle boulder branch brass bread breeze brick bridge bronze brook brush bucket butter button cabin cactus camel candle canoe canyon carpet castle cedar cello chalk cherry chestnut cider cinder circle citrus clay cliff clock clover coast cobalt cocoa comet copper coral cotton cradle crane crater cricket crystal curtain cypress daisy dawn delta desert dolphin dune eagle ember engine falcon feather fennel fern ferry fiddle field fig flint forest fossil fountain fox galaxy garden garlic ginger glacier glass globe granite grape gravel grove guitar hammer harbor harvest hazel heron hickory hill honey horizon hornet island ivory ivy jasmine jigsaw juniper kayak kettle kite ladder lagoon lake lamp lantern lark laurel lava lemon lentil lilac lily linen lion lizard lobster lotus magnet mango maple marble marsh meadow melon mint mirror mist moss mountain nectar needle nest nickel nutmeg oak oasis ocean olive onion opal orange orbit orchard orchid otter owl oyster paddle palm panda paper parsley pastel peach pebble pecan pepper petal piano pigeon pillow pine planet plaza plum pocket pond poplar poppy prairie prism pumpkin quail quarry quartz quilt rabbit raven reef ribbon river robin rocket rose saddle saffron sage sail salmon sand sapling scarf sequoia shadow shell shore silver slate snow socket sparrow spice spring spruce squash stone storm summit sunset swan tango teapot temple thistle thunder tidal tiger timber tulip tunnel turtle valley velvet walnut willow`.split(
    ' ',
  )

/** Something like "tidal-orchard-19-lamp": easy to read out, and an admin can type over it. */
export function suggestPassword() {
  const [a, b, c, ...number] = crypto.getRandomValues(new Uint8Array(5))
  return [words[a], words[b], 10 + (number[0] % 90), words[c]].join('-')
}
