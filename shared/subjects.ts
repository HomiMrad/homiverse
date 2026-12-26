import type { L } from './types.ts';

/**
 * Every school subject, in the order the website shows them. `sign` is the little motif on its tile and
 * `grades` the first and last grade with quizzes (10 to 12 are the first three years of secondary school).
 */
export interface SubjectInfo { slug: string; name: L; sign: string; grades: [number, number]; colour: string }
const n = (cs: string, en: string, sk: string, pl: string, uk: string, vi: string, de: string, ru: string): L => ({ cs, en, sk, pl, uk, vi, de, ru });

export const SUBJECTS: SubjectInfo[] = [
  { slug: 'math', sign: '−3 + 5', grades: [1, 9], colour: '#3547e8', name: n('Matematika', 'Mathematics', 'Matematika', 'Matematyka', 'Математика', 'Toán', 'Mathematik', 'Математика') },
  { slug: 'czech', sign: 'i / y', grades: [1, 9], colour: '#c92a3a', name: n('Čeština', 'Czech', 'Čeština', 'Czeski', 'Чеська мова', 'Tiếng Séc', 'Tschechisch', 'Чешский язык') },
  { slug: 'english', sign: 'Hello!', grades: [1, 9], colour: '#0b7a75', name: n('Angličtina', 'English', 'Angličtina', 'Angielski', 'Англійська', 'Tiếng Anh', 'Englisch', 'Английский') },
  { slug: 'german', sign: 'der, die', grades: [6, 9], colour: '#8a5a00', name: n('Němčina', 'German', 'Nemčina', 'Niemiecki', 'Німецька', 'Tiếng Đức', 'Deutsch', 'Немецкий') },
  { slug: 'first-science', sign: '10:30', grades: [1, 3], colour: '#2c7d32', name: n('Prvouka', 'First science', 'Prvouka', 'Edukacja wczesnoszkolna', 'Я досліджую світ', 'Tự nhiên và xã hội', 'Sachkunde', 'Окружающий мир') },
  { slug: 'science', sign: '100 °C', grades: [4, 5], colour: '#1f7a4d', name: n('Přírodověda', 'Science', 'Prírodoveda', 'Przyroda', 'Природознавство', 'Khoa học', 'Naturkunde', 'Природоведение') },
  { slug: 'homeland', sign: 'CZ', grades: [4, 5], colour: '#a63d2f', name: n('Vlastivěda', 'Czech lands', 'Vlastiveda', 'Wiedza o Czechach', 'Чехія: країна й історія', 'Đất nước Séc', 'Heimatkunde', 'Чехия: страна и история') },
  { slug: 'biology', sign: 'DNA', grades: [6, 9], colour: '#2e6f1f', name: n('Přírodopis', 'Biology', 'Biológia', 'Biologia', 'Біологія', 'Sinh học', 'Biologie', 'Биология') },
  { slug: 'geography', sign: '50° N', grades: [6, 9], colour: '#0f6c9c', name: n('Zeměpis', 'Geography', 'Geografia', 'Geografia', 'Географія', 'Địa lý', 'Geografie', 'География') },
  { slug: 'history', sign: '1348', grades: [6, 9], colour: '#7a4320', name: n('Dějepis', 'History', 'Dejepis', 'Historia', 'Історія', 'Lịch sử', 'Geschichte', 'История') },
  { slug: 'physics', sign: 'F = m·a', grades: [6, 12], colour: '#4a35b8', name: n('Fyzika', 'Physics', 'Fyzika', 'Fizyka', 'Фізика', 'Vật lý', 'Physik', 'Физика') },
  { slug: 'chemistry', sign: 'H₂O', grades: [8, 9], colour: '#8b2a86', name: n('Chemie', 'Chemistry', 'Chémia', 'Chemia', 'Хімія', 'Hóa học', 'Chemie', 'Химия') },
  { slug: 'computing', sign: '</>', grades: [4, 9], colour: '#2b3a55', name: n('Informatika', 'Computer science', 'Informatika', 'Informatyka', 'Інформатика', 'Tin học', 'Informatik', 'Информатика') },
  { slug: 'civics', sign: '§', grades: [6, 9], colour: '#5a4a9c', name: n('Občanka', 'Civics', 'Občianska náuka', 'Wiedza o społeczeństwie', 'Громадянська освіта', 'Giáo dục công dân', 'Politische Bildung', 'Обществознание') },
  { slug: 'money', sign: '100 Kč', grades: [5, 9], colour: '#1d6b57', name: n('Finanční gramotnost', 'Money skills', 'Finančná gramotnosť', 'Finanse', 'Фінансова грамотність', 'Kiến thức tài chính', 'Finanzwissen', 'Финансовая грамотность') },
  { slug: 'music', sign: '♪ ♫', grades: [1, 9], colour: '#b0246a', name: n('Hudebka', 'Music', 'Hudobná výchova', 'Muzyka', 'Музика', 'Âm nhạc', 'Musik', 'Музыка') },
  { slug: 'art', sign: '● ▲ ■', grades: [1, 9], colour: '#b8480f', name: n('Výtvarka', 'Art', 'Výtvarná výchova', 'Plastyka', 'Мистецтво', 'Mỹ thuật', 'Kunst', 'Искусство') },
  { slug: 'health', sign: '155', grades: [6, 9], colour: '#c0283f', name: n('Zdraví a první pomoc', 'Health and first aid', 'Zdravie a prvá pomoc', 'Zdrowie i pierwsza pomoc', 'Здоров’я і перша допомога', 'Sức khỏe và sơ cứu', 'Gesundheit und Erste Hilfe', 'Здоровье и первая помощь') },
  { slug: 'traffic', sign: 'STOP', grades: [1, 5], colour: '#a8201a', name: n('Dopravní výchova', 'Traffic safety', 'Dopravná výchova', 'Bezpieczeństwo na drodze', 'Безпека на дорозі', 'An toàn giao thông', 'Verkehrserziehung', 'Безопасность на дороге') },
  { slug: 'spanish', sign: '¡Hola!', grades: [7, 9], colour: '#a35200', name: n('Španělština', 'Spanish', 'Španielčina', 'Hiszpański', 'Іспанська', 'Tiếng Tây Ban Nha', 'Spanisch', 'Испанский') },
  { slug: 'french', sign: 'Ça va ?', grades: [7, 9], colour: '#2450a8', name: n('Francouzština', 'French', 'Francúzština', 'Francuski', 'Французька', 'Tiếng Pháp', 'Französisch', 'Французский') },
  { slug: 'russian', sign: 'Привет', grades: [7, 9], colour: '#6b3a7d', name: n('Ruština', 'Russian', 'Ruština', 'Rosyjski', 'Російська', 'Tiếng Nga', 'Russisch', 'Русский') },
  { slug: 'exams', sign: '9 → SŠ', grades: [9, 9], colour: '#3a3f4b', name: n('Přijímačky na střední', 'Entrance exams', 'Prijímačky na strednú', 'Egzaminy wstępne', 'Вступні іспити', 'Ôn thi vào cấp ba', 'Aufnahmeprüfung', 'Вступительные экзамены') },
  { slug: 'general', sign: '? !', grades: [1, 9], colour: '#6a4b00', name: n('Všeobecné znalosti', 'General knowledge', 'Všeobecné vedomosti', 'Wiedza ogólna', 'Загальні знання', 'Kiến thức chung', 'Allgemeinwissen', 'Общие знания') },
];
export const subjectInfo = (slug: string) => SUBJECTS.find((x) => x.slug === slug);
