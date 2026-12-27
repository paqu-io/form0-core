/** Why a request did nothing, as every answer says it. */
export const failed = (code, message) => ({
  status: 'failed',
  eligible: false,
  payload: null,
  operations: [],
  validationIssues: [],
  issues: [{ code, message, instancePath: [] }],
});
