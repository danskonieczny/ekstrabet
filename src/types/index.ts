export interface Team {
    id: number;
    shortName: string;
    name: string;
    league: "PGE Ekstraliga" | "2 Ekstraliga";
    logo: string;
}

export type League = Team["league"];

export interface Match {
    id: string;
    round: number;
    homeTeam: Team;
    awayTeam: Team;
    date: string;
    league: "PGE Ekstraliga" | "2 Ekstraliga";
    homeScore?: number;
    awayScore?: number;
    isFinished: boolean;
    stage?: string | null;
    teamsKnown?: boolean;
}

export interface Bet {
    id: number;
    matchId: string;
    userId: string;
    predictedHome: number;
    predictedAway: number;
    isNitro?: boolean;
    points?: number;
}

export interface User {
    id: string;
    username: string;
    name: string;
    email?: string;
    avatar?: string;
    // totalPoints: number;
    role: "user" | "admin";
}

// Sesja użytkownika
export interface Session {
    user: User;
}
