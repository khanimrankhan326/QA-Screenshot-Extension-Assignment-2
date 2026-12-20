export const schema = {
  type: 'object',
  properties: {
    issue_type: {type: 'string'},
    severity: {type: 'string', enum: ['Low', 'Medium', 'High', 'Critical']},
    summary: {type: 'string'},
    recommended_action: {type: 'string'},
    requires_human_review: {type: 'boolean'}
  },
  required: ['issue_type', 'severity', 'summary', 'recommended_action', 'requires_human_review'],
  additionalProperties: false
};
export const geminiSchema = Object.fromEntries(Object.entries(schema).filter(([key]) => key !== 'additionalProperties'));
export function validate(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'Expected a JSON object';
  const keys = Object.keys(schema.properties);
  for (const name of schema.required) if (!Object.hasOwn(value, name)) return `Missing ${name}`;
  for (const name of Object.keys(value)) if (!keys.includes(name)) return `Unexpected field ${name}`;
  for (const [name, def] of Object.entries(schema.properties)) {
    if (typeof value[name] !== def.type) return `Invalid type for ${name}`;
    if (def.enum && !def.enum.includes(value[name])) return `Invalid value for ${name}`;
    if (def.type === 'string' && !value[name].trim()) return `Empty ${name}`;
  }
  return null;
}
