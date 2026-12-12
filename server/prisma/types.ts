export interface User {
    id: string; username: string; name: string;
    email?: string; avatar?: string; role: "user" | "admin";
  }
  export interface Bet {
    id: number; matchId: string; userId: string;
    predictedHome: number; predictedAway: number;
    isNitro?: boolean; points?: number;
  }