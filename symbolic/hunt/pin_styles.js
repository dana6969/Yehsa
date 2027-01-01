// Artwork is independent of a mark's role in the scent and sighting tools.
export const PIN_GROUPS = {
  Essentials: [
    ["stand","Stand","■"], ["trail","Trail","┅"], ["bedding","Bedding","▲"], ["sighting","Sighting","👁"],
    ["blind","Blind","🛖"], ["camera","Trail camera","📷"], ["scrape","Scrape","✕"], ["rub","Rub","🪵"],
    ["shot","Shot site","🎯"], ["recovery","Recovered","✓"], ["parking","Parking","P"], ["waypoint","Waypoint","★"]
  ],
  Wildlife: [
    ["deer","Deer","🦌"], ["moose","Moose","🫎"], ["bear","Bear","🐻"], ["turkey","Turkey","🦃"],
    ["duck","Duck","🦆"], ["fox","Fox","🦊"], ["rabbit","Rabbit","🐇"], ["boar","Boar","🐗"],
    ["wolf","Wolf","🐺"], ["fish","Fish","🐟"]
  ],
  Scouting: [
    ["tracks","Tracks","🐾"], ["droppings","Droppings","●●"], ["blood","Blood sign","🩸"], ["feather","Feathers","🪶"],
    ["glass","Lookout","🔭"], ["wind","Wind check","💨"], ["crossing","Crossing","⇄"], ["funnel","Funnel","⋈"]
  ],
  Habitat: [
    ["water","Water source","💧"], ["creek","Creek","≋"], ["ridge","Ridge","⛰"], ["pine","Evergreens","🌲"],
    ["oak","Hardwoods","🌳"], ["corn","Food plot","🌽"], ["apple","Apple trees","🍎"], ["marsh","Wetland","🌿"]
  ],
  Access: [
    ["camp","Camp","⛺"], ["truck","Truck","🛻"], ["boat","Boat launch","🛶"], ["gate","Gate","🔒"],
    ["boundary","Boundary","🚩"], ["closed","No entry","⛔"], ["hazard","Hazard","⚠"], ["meet","Meet here","🤝"],
    ["aid","First aid","✚"], ["exit","Exit","➜"]
  ]
};
export const PIN_ICONS = Object.entries(PIN_GROUPS).flatMap(([group,items]) =>
  items.map(([id,label,glyph]) => ({id,label,glyph,group})));
export const PIN_COLORS = [
  ["orange","Blaze orange","#FF9138"], ["yellow","Yellow","#FFDF42"], ["red","Red","#FF6363"],
  ["pink","Pink","#FF89D1"], ["violet","Violet","#C39BFF"], ["blue","Blue","#73A6FF"],
  ["sky","Sky","#65DBFF"], ["teal","Teal","#41DBBF"], ["green","Green","#74D873"],
  ["lime","Lime","#C1EE56"], ["sand","Sand","#DCB486"], ["white","White","#FFFFFF"]
].map(([id,label,hex])=>({id,label,hex}));

export function pinStyle(mark) {
  const icon = PIN_ICONS.find(i => i.id === mark.icon) || PIN_ICONS.find(i => i.id === mark.kind) || PIN_ICONS[11];
  const color = PIN_COLORS.find(c => c.id === mark.color);
  return {icon, color, description: [icon.label, color?.label].filter(Boolean).join(", ")};
}
export function pinFields({icon,color}) {
  return {
    ...(PIN_ICONS.some(i=>i.id===icon) ? {icon} : {}),
    ...(PIN_COLORS.some(c=>c.id===color) ? {color} : {})
  };
}
