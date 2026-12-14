
export class PlanExecutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CustomError";
  }
}