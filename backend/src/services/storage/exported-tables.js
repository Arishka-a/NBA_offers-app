// Tables that participate in the Oracle export.
// Order matters for INIT_FROM_PG (parents → children) so that, if the target
// is later swapped to a real Oracle with FK constraints, inserts succeed.

module.exports = [
  // dictionaries
  'products',
  'ownership_types',
  'channels',

  // independent
  'hardware',
  'avp_rules',
  'vas_data',
  'vas_offers',
  'vas_list',
  'multioffers',
  'offer_restrictions',
  'product_offer',
  'product_channel',
  'contact_policy',
  'contact_policy_channels',
  'packet_changes',
  'offers_external',

  // depends on products + hardware + ownership_types
  'offers',
  // depends on offers
  'offer_channel_status',
];
