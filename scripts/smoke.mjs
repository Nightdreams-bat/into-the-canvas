import 'dotenv/config';
import OpenAI from 'openai';

if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is required in .env');
const model = process.env.MODEL ?? 'gpt-6.2-astra';
const response = await new OpenAI().responses.create({ model, input: 'Say OK' });
console.log(response.output_text.trim());
console.log(`Model: ${model}`);
