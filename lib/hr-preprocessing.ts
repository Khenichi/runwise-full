/** Calculates age at the recorded activity date using date of birth in profile. */
export function ageOnDate(birthDate: string, sessionDate: string): number {
  const birth = birthDate.split('-').map(Number);
  const at = new Date(sessionDate);
  if (birth.length !== 3 || birth.some(v => !Number.isFinite(v)) || Number.isNaN(at.getTime())) {
    throw new Error('Tanggal lahir pada profil belum valid.');
  }
  const year = at.getFullYear(), month = at.getMonth() + 1, day = at.getDate();
  return year - birth[0] - (month < birth[1] || (month === birth[1] && day < birth[2]) ? 1 : 0);
}
