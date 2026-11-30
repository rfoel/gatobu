// Lambda da API (API Gateway HTTP API → aqui): a mesma API do servidor local, com DynamoDB e SES.
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { Resource } from 'sst';
import { createApp } from './app';
import { createApi } from './api';
import { DynamoStore } from './dynamo-store';
import { consoleMailer, sesMailer } from './email';

const env = Resource as unknown as { Table: { name: string } };
const app = createApp({
  store: new DynamoStore(env.Table.name),
  mailer: process.env.MAIL_FROM ? sesMailer(process.env.MAIL_FROM) : consoleMailer,
  bots: true,
});
const api = createApi(app);

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const body = event.body ? (event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body) : null;
  const out = await api.http({
    method: event.requestContext.http.method,
    path: event.rawPath,
    headers: { ...event.headers } as Record<string, string | undefined>,
    query: (event.queryStringParameters ?? {}) as Record<string, string | undefined>,
    body,
  });
  return { statusCode: out.status, headers: out.headers, body: out.body };
}
