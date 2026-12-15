/**
 * The words on the guest page and the front-desk card that are not in a
 * component, kept together so copy.test.ts can check them: no drink,
 * discount, price or dollar wording, and the 18+ / no-guaranteed-entry lines.
 */

export const GUEST_PERKS = [
  { icon: '🎟️', title: 'Guest list at our clubs', text: 'Sign up in a few taps and get a QR for the door. 18+ with valid photo ID.' },
  { icon: '⭐', title: 'Priority table requests', text: 'Your table request is looked at first, subject to availability.' },
  { icon: '🍰', title: 'Welcome dessert', text: 'A little something sweet with your first booking at our restaurants.' },
  { icon: '🛋️', title: 'Priority VIP booth enquiries', text: 'Planning with a group? Your enquiry gets a faster reply.' },
]

export const GUEST_DISCLAIMER =
  'Guest list is not a guarantee of entry and is subject to availability, venue capacity, dress code and management discretion. Club entry is 18+ with valid photo ID.'

export const CARD_VENUE_LINES = [
  { region: 'Brisbane', venues: 'Ember & Ash · Night Market · Su Casa · Eclipse · After Dark' },
  { region: 'Gold Coast', venues: 'Ju Ju · Pump · Mamacita' },
]

export const CARD_FINE_PRINT =
  'Club entry is 18+ with valid photo ID. Guest list is not a guarantee of entry and is subject to availability, venue capacity and management discretion. Offers subject to availability.'
