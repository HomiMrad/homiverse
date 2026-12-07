export type Lang = 'cs' | 'en';
/** A text that exists in every supported language. */
export type L = Record<Lang, string>;
export type Difficulty = 'easy' | 'medium' | 'hard';
/** matching / ordering are reserved: the database accepts them, the first release does not play them. */
export type QuestionType = 'choice' | 'truefalse' | 'number';
export type ModeId = 'starforge' | 'dino' | 'cyber' | 'treasure' | 'wild';
export type Phase = 'lobby' | 'tutorial' | 'countdown' | 'question' | 'reveal' | 'action' | 'results';

export interface Avatar {
  char: string; color: number; hair: string; hat: string; glasses: string; outfit: string; item: string; scene: string;
}

export interface QuestionData {
  /** choice */ options?: L[]; correct?: number;
  /** truefalse */ truth?: boolean;
  /** number */ answer?: number;
}
export interface Question {
  id: number; quizId: number; position: number; type: QuestionType; text: L; data: QuestionData;
  explanation: L; difficulty: Difficulty; grade: number; topicId: number; timeLimit: number;
}
export interface Topic { id: number; subjectId: number; grade: number; name: L; sort: number; quizCount?: number }
export interface Subject { id: number; slug: string; name: L }
export interface Quiz {
  id: number; subjectId: number; topicId: number; grade: number; title: L; description: L; difficulty: Difficulty | 'mixed';
  published: boolean; featured: boolean; questionCount: number; estMinutes: number;
}

export interface RoomSettings {
  rounds: number; shuffle: boolean; speedBonus: boolean; timeFactor: number; actionSeconds: number;
  autoAdvance: boolean; chat: boolean; lateJoin: boolean; locked: boolean;
}

export type Answer = number | boolean;

export interface GameEvent { id: number; key: string; params: Record<string, string | number> }

export interface ActionOption {
  id: string; cost: number; enabled: boolean;
  /** short machine-readable facts the client turns into localized text */
  info?: Record<string, string | number | boolean>;
  /** option needs one of these as its argument */
  targets?: { id: string; label?: string; avatar?: Avatar }[];
}
export interface Puzzle { kind: 'mirror' | 'next'; sequence: number[]; options: number[][] }

export interface PublicPlayer {
  id: string; nick: string; avatar: Avatar; team: 0 | 1 | null; connected: boolean; score: number; rank: number;
  ready: boolean; answered: boolean; hearts: number | null; out: boolean;
}
export interface HostPlayer extends PublicPlayer {
  correct: number; wrong: number; accuracy: number | null; flags: Flag[]; acted: boolean;
}
export interface Flag { key: 'fast' | 'duplicate' | 'reconnect' | 'spam'; count: number }

export interface PublicQuestion {
  type: QuestionType; text: L; options?: L[]; difficulty: Difficulty; special: boolean; storm: boolean;
}
export interface Reveal {
  correct: Answer; explanation: L; right: number; wrong: number; none: number; distribution: number[];
}
export interface TeamView { score: number; avgAccuracy: number | null; size: number; data: any }

export interface Snapshot {
  pin: string; phase: Phase; paused: boolean; hostAway: boolean; remainingMs: number | null; durationMs: number | null;
  round: number; rounds: number; mode: ModeId; quiz: { title: L; grade: number }; settings: RoomSettings;
  playerCount: number; players: PublicPlayer[]; question: PublicQuestion | null; reveal: Reveal | null;
  answeredCount: number; actedCount: number; teams: TeamView[] | null; standing: number | null; season: string | null; events: GameEvent[];
}
export interface PlayerSnapshot extends Snapshot {
  me: {
    id: string; nick: string; avatar: Avatar; team: 0 | 1 | null; score: number; rank: number; ready: boolean;
    correct: number; wrong: number; streak: number; resource: number; hearts: number | null; out: boolean;
    answer: Answer | null; answered: boolean;
    last: { correct: boolean; answered: boolean; points: number; resource: number } | null;
    acted: boolean; options: ActionOption[]; puzzle: Puzzle | null; data: any;
    outcome: GameEvent | null;
  };
}
export interface HostSnapshot extends Snapshot {
  players: HostPlayer[];
  analytics: {
    correct: number; wrong: number; accuracy: number | null;
    byDifficulty: Record<Difficulty, { correct: number; wrong: number }>;
    questions: { round: number; text: L; difficulty: Difficulty; right: number; wrong: number; none: number }[];
  };
  showcase: { id: string; nick: string; avatar: Avatar; data: any }[];
  chatLog: ChatMessage[];
}
export interface ChatMessage { id: number; playerId: string; nick: string; msg: number }
export type Ack<T = {}> = ({ ok: true } & T) | { ok: false; error: string };
