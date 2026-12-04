const DCL_SHIPS = [
  { class: 'Magic Class',    name: 'Disney Magic' },
  { class: 'Magic Class',    name: 'Disney Wonder' },
  { class: 'Dream Class',    name: 'Disney Dream' },
  { class: 'Dream Class',    name: 'Disney Fantasy' },
  { class: 'Wish Class',     name: 'Disney Wish' },
  { class: 'Wish Class',     name: 'Disney Treasure' },
  { class: 'Wish Class',     name: 'Disney Destiny' },
  { class: 'Adventure Class', name: 'Disney Adventure' },
];

const RESORT_GROUPS = [
  { label: null, options: [{ tier: '', name: 'Off-site / Day Guest' }] },
  { label: 'Value Resorts', options: [
    { tier: 'value', name: 'All-Star Movies Resort' },
    { tier: 'value', name: 'All-Star Music Resort' },
    { tier: 'value', name: 'All-Star Sports Resort' },
    { tier: 'value', name: 'Art of Animation Resort' },
    { tier: 'value', name: 'Pop Century Resort' },
  ]},
  { label: 'Moderate Resorts', options: [
    { tier: 'moderate', name: 'Caribbean Beach Resort' },
    { tier: 'moderate', name: 'Coronado Springs Resort' },
    { tier: 'moderate', name: 'Port Orleans – French Quarter' },
    { tier: 'moderate', name: 'Port Orleans – Riverside' },
  ]},
  { label: 'Deluxe Resorts', options: [
    { tier: 'deluxe', name: 'Animal Kingdom Lodge' },
    { tier: 'deluxe', name: 'Beach Club Resort' },
    { tier: 'deluxe', name: 'BoardWalk Inn' },
    { tier: 'deluxe', name: 'Contemporary Resort' },
    { tier: 'deluxe', name: 'Grand Floridian Resort & Spa' },
    { tier: 'deluxe', name: 'Polynesian Village Resort' },
    { tier: 'deluxe', name: 'Wilderness Lodge' },
    { tier: 'deluxe', name: 'Yacht Club Resort' },
    { tier: 'deluxe', name: 'Swan Hotel' },
    { tier: 'deluxe', name: 'Dolphin Hotel' },
    { tier: 'deluxe', name: 'Swan Reserve' },
  ]},
  { label: 'Deluxe Villa / DVC', options: [
    { tier: 'deluxe', name: 'Animal Kingdom Villas – Kidani Village' },
    { tier: 'deluxe', name: 'Bay Lake Tower at Contemporary Resort' },
    { tier: 'deluxe', name: 'Beach Club Villas' },
    { tier: 'deluxe', name: 'BoardWalk Villas' },
    { tier: 'deluxe', name: 'Boulder Ridge Villas at Wilderness Lodge' },
    { tier: 'deluxe', name: 'Copper Creek Villas & Cabins at Wilderness Lodge' },
    { tier: 'deluxe', name: 'Fort Wilderness – Cabins' },
    { tier: 'deluxe', name: 'Lakeshore Lodge' },
    { tier: 'deluxe', name: 'Old Key West Resort' },
    { tier: 'deluxe', name: 'Polynesian Villas & Bungalows' },
    { tier: 'deluxe', name: 'Riviera Resort' },
    { tier: 'deluxe', name: 'Saratoga Springs Resort & Spa' },
    { tier: 'deluxe', name: 'Treehouse Villas at Saratoga Springs' },
    { tier: 'deluxe', name: 'Villas at Grand Floridian Resort' },
  ]},
  { label: 'Campground', options: [
    { tier: 'value', name: 'Fort Wilderness – Campsites' },
  ]},
];

const PARK_ICONS = {
  'Magic Kingdom':     'icons/magic-kingdom.svg',
  'EPCOT':             'icons/epcot.svg',
  'Hollywood Studios': 'icons/hollywood-studios.svg',
  'Animal Kingdom':    'icons/animal-kingdom.svg',
};
