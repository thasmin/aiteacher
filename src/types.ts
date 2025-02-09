export interface Title {
	rowid: number;
	name: string;
	author: string;
}

export interface Chapter {
	rowid: number;
	titleId: number;
	num: number;
	name: string;
}

export interface LO {
	rowid: number;
	chapterId: number;
	name: string;
	description: string;
}

export interface Question {
	rowid: number;
	text: string;
}

export interface Answer {
	rowid: number;
	text: string;
	score: number;
	feedback: string;
	nextSteps: string[];
}
