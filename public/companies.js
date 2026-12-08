export const companyNames = {
  concept: 'Concept Photography',
  rio: 'Rio Ad Agency',
  both: 'Both Companies',
};

export const operatingCompanies = ['concept', 'rio'];
export const companyLabel = (value) => Object.hasOwn(companyNames, value) ? companyNames[value] : 'Review needed';

export function belongsToCompany(membership, company) {
  return operatingCompanies.includes(company) && (membership === company || membership === 'both');
}
