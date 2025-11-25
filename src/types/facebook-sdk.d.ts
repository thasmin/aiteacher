declare module "facebook-nodejs-business-sdk" {
	export class UserData {
		setEmail(email: string): this;
		setClientIpAddress(ip: string): this;
		setClientUserAgent(userAgent: string): this;
	}

	export class CustomData {
		setContentName(name: string): this;
		setValue(value: number): this;
		setCurrency(currency: string): this;
	}

	export class ServerEvent {
		setEventName(name: string): this;
		setEventTime(timestamp: number): this;
		setUserData(userData: UserData): this;
		setCustomData(customData: CustomData): this;
		setEventSourceUrl(url: string): this;
		setActionSource(source: string): this;
		setEventId(id: string): this;
	}

	export class EventRequest {
		constructor(accessToken: string, pixelId: string);
		setEvents(events: ServerEvent[]): this;
		setTestEventCode(testEventCode: string): this;
		execute(): Promise<unknown>;
	}
}
