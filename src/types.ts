export interface Title {
	rowid: number;
	name: string;
	author: string;
}

export interface Chapter {
	rowid: number;
	num: number;
	name: string;
}

export interface LO {
	rowid: number;
	name: string;
	description: string;
}

export interface Question {
	rowid: number;
	text: string;
}
