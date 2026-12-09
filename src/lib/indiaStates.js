const CANONICAL_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
];

const STATE_ALIASES = new Map([
  ['andhra pradesh', 'Andhra Pradesh'],
  ['ap', 'Andhra Pradesh'],
  ['arunachal pradesh', 'Arunachal Pradesh'],
  ['assam', 'Assam'],
  ['bihar', 'Bihar'],
  ['chhattisgarh', 'Chhattisgarh'],
  ['chattisgarh', 'Chhattisgarh'],
  ['cg', 'Chhattisgarh'],
  ['goa', 'Goa'],
  ['gujarat', 'Gujarat'],
  ['gujrat', 'Gujarat'],
  ['gj', 'Gujarat'],
  ['haryana', 'Haryana'],
  ['hr', 'Haryana'],
  ['himachal pradesh', 'Himachal Pradesh'],
  ['hp', 'Himachal Pradesh'],
  ['jharkhand', 'Jharkhand'],
  ['jh', 'Jharkhand'],
  ['karnataka', 'Karnataka'],
  ['ka', 'Karnataka'],
  ['kerala', 'Kerala'],
  ['kl', 'Kerala'],
  ['madhya pradesh', 'Madhya Pradesh'],
  ['mp', 'Madhya Pradesh'],
  ['maharashtra', 'Maharashtra'],
  ['maharastra', 'Maharashtra'],
  ['mh', 'Maharashtra'],
  ['manipur', 'Manipur'],
  ['meghalaya', 'Meghalaya'],
  ['mizoram', 'Mizoram'],
  ['nagaland', 'Nagaland'],
  ['odisha', 'Odisha'],
  ['orissa', 'Odisha'],
  ['od', 'Odisha'],
  ['punjab', 'Punjab'],
  ['pb', 'Punjab'],
  ['rajasthan', 'Rajasthan'],
  ['rajsthan', 'Rajasthan'],
  ['rj', 'Rajasthan'],
  ['sikkim', 'Sikkim'],
  ['tamil nadu', 'Tamil Nadu'],
  ['tamilnadu', 'Tamil Nadu'],
  ['tn', 'Tamil Nadu'],
  ['telangana', 'Telangana'],
  ['tg', 'Telangana'],
  ['ts', 'Telangana'],
  ['tripura', 'Tripura'],
  ['uttar pradesh', 'Uttar Pradesh'],
  ['up', 'Uttar Pradesh'],
  ['uttarakhand', 'Uttarakhand'],
  ['uttaranchal', 'Uttarakhand'],
  ['uk', 'Uttarakhand'],
  ['ua', 'Uttarakhand'],
  ['west bengal', 'West Bengal'],
  ['wb', 'West Bengal'],
  ['delhi', 'Delhi'],
  ['new delhi', 'Delhi'],
  ['nct of delhi', 'Delhi'],
  ['dl', 'Delhi'],
  ['chandigarh', 'Chandigarh'],
  ['jammu and kashmir', 'Jammu and Kashmir'],
  ['jammu & kashmir', 'Jammu and Kashmir'],
  ['jk', 'Jammu and Kashmir'],
  ['ladakh', 'Ladakh'],
  ['lakshadweep', 'Lakshadweep'],
  ['puducherry', 'Puducherry'],
  ['pondicherry', 'Puducherry'],
  ['andaman and nicobar islands', 'Andaman and Nicobar Islands'],
  ['andaman & nicobar islands', 'Andaman and Nicobar Islands'],
  ['andaman and nicobar', 'Andaman and Nicobar Islands'],
  ['dadra and nagar haveli and daman and diu', 'Dadra and Nagar Haveli and Daman and Diu'],
  ['dadra and nagar haveli', 'Dadra and Nagar Haveli and Daman and Diu'],
  ['daman and diu', 'Dadra and Nagar Haveli and Daman and Diu'],
]);

const STATE_SHORT_CODES = {
  'Andhra Pradesh': 'AP',
  'Arunachal Pradesh': 'AR',
  Assam: 'AS',
  Bihar: 'BR',
  Chhattisgarh: 'CG',
  Goa: 'GA',
  Gujarat: 'GJ',
  Haryana: 'HR',
  'Himachal Pradesh': 'HP',
  Jharkhand: 'JH',
  Karnataka: 'KA',
  Kerala: 'KL',
  'Madhya Pradesh': 'MP',
  Maharashtra: 'MH',
  Manipur: 'MN',
  Meghalaya: 'ML',
  Mizoram: 'MZ',
  Nagaland: 'NL',
  Odisha: 'OD',
  Punjab: 'PB',
  Rajasthan: 'RJ',
  Sikkim: 'SK',
  'Tamil Nadu': 'TN',
  Telangana: 'TS',
  Tripura: 'TR',
  'Uttar Pradesh': 'UP',
  Uttarakhand: 'UK',
  'West Bengal': 'WB',
  'Andaman and Nicobar Islands': 'AN',
  Chandigarh: 'CH',
  'Dadra and Nagar Haveli and Daman and Diu': 'DD',
  Delhi: 'DL',
  'Jammu and Kashmir': 'JK',
  Ladakh: 'LA',
  Lakshadweep: 'LD',
  Puducherry: 'PY',
};

export function normalizeStateName(raw) {
  if (!raw) return '';
  const cleaned = String(raw)
    .replace(/[(),.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!cleaned) return '';
  if (STATE_ALIASES.has(cleaned)) {
    return STATE_ALIASES.get(cleaned);
  }
  for (const canonical of CANONICAL_STATES) {
    if (cleaned.includes(canonical.toLowerCase())) {
      return canonical;
    }
  }
  return '';
}

export function stateFromPincode(pincode) {
  const pin = String(pincode || '').replace(/\D/g, '');
  if (pin.length !== 6) return '';
  const p2 = Number(pin.slice(0, 2));
  const p3 = Number(pin.slice(0, 3));
  if (p2 === 11) return 'Delhi';
  if (p2 >= 12 && p2 <= 13) return 'Haryana';
  if (p3 === 160) return 'Chandigarh';
  if (p2 >= 14 && p2 <= 16) return 'Punjab';
  if (p2 === 17) return 'Himachal Pradesh';
  if (p3 === 194) return 'Ladakh';
  if (p2 >= 18 && p2 <= 19) return 'Jammu and Kashmir';
  if ([244, 246, 247, 248, 249, 262, 263].includes(p3)) return 'Uttarakhand';
  if (p2 >= 20 && p2 <= 28) return 'Uttar Pradesh';
  if (p2 >= 30 && p2 <= 34) return 'Rajasthan';
  if (p2 >= 36 && p2 <= 39) return 'Gujarat';
  if (p3 === 403) return 'Goa';
  if (p2 >= 40 && p2 <= 44) return 'Maharashtra';
  if (p2 >= 45 && p2 <= 48) return 'Madhya Pradesh';
  if (p2 === 49) return 'Chhattisgarh';
  if (p2 === 50) return 'Telangana';
  if (p2 >= 51 && p2 <= 53) return 'Andhra Pradesh';
  if (p2 >= 56 && p2 <= 59) return 'Karnataka';
  if (p3 === 605 || p3 === 609) return 'Puducherry';
  if (p2 >= 60 && p2 <= 64) return 'Tamil Nadu';
  if (p3 === 682) return 'Lakshadweep';
  if (p2 >= 67 && p2 <= 69) return 'Kerala';
  if (p3 === 737) return 'Sikkim';
  if (p3 === 744) return 'Andaman and Nicobar Islands';
  if (p2 >= 70 && p2 <= 74) return 'West Bengal';
  if (p2 >= 75 && p2 <= 77) return 'Odisha';
  if (p2 === 78) return 'Assam';
  if (p3 >= 790 && p3 <= 792) return 'Arunachal Pradesh';
  if (p3 >= 793 && p3 <= 794) return 'Meghalaya';
  if (p3 === 795) return 'Manipur';
  if (p3 === 796) return 'Mizoram';
  if (p3 >= 797 && p3 <= 798) return 'Nagaland';
  if (p3 === 799) return 'Tripura';
  if (p2 >= 80 && p2 <= 82) return 'Bihar';
  if (p2 >= 83 && p2 <= 85) return 'Jharkhand';
  return '';
}

export function getStateShortCode(stateName) {
  return STATE_SHORT_CODES[stateName] || (stateName ? stateName.slice(0, 2).toUpperCase() : 'IN');
}

export { CANONICAL_STATES };
