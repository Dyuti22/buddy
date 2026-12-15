// Blank starting state. Your own data is loaded once from your private
// "My starting data.json" file (Settings > Restore), so none of it lives in this public code.
window.SEED = function () {
  const pad = n => String(n).padStart(2, '0'), d = new Date();
  const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return {
    v: 2, savedAt: 0, blank: true, start: today, goalDays: 365,
    settings: { kcal: 1700, protein: 100, proteinMin: 80, cheatPerWeek: 1, wkMin: 2, wkMax: 3, sleepBy: '23:30', studyStart: today },
    stepGoals: [{ from: today, goal: 5000 }],
    days: {}, foods: {}, periods: [], timer: null,
    courses: [{ id: 'c1', name: 'My course', daily: 60, lectures: Array.from({ length: 10 }, (_, i) => ({ n: i + 1, t: 'Lecture ' + (i + 1), done: null })) }]
  };
};
