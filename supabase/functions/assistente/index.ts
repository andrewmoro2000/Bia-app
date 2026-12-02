// Bia App — função "assistente" (Supabase Edge Function).
// Recebe a conversa do app, chama o Claude e devolve a resposta.
// As ferramentas são executadas no próprio app, que pede confirmação antes de gravar.
//
// Configuração no Supabase:
//   1. Edge Functions → Secrets: crie ANTHROPIC_API_KEY com a chave do console.anthropic.com
//   2. Edge Functions → Deploy a new function → Via Editor, nome "assistente", cole este arquivo e faça o deploy.
//      Deixe "Verify JWT" ligado: só quem entrou no app com a conta da Bia Gourmet consegue usar.

import Anthropic from "npm:@anthropic-ai/sdk@1.16.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const resposta = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Lê ANTHROPIC_API_KEY dos segredos da função.
const client = new Anthropic();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return resposta({ erro: "Use POST." }, 405);

  let corpo: { system?: string; tools?: Anthropic.Beta.BetaTool[]; messages?: Anthropic.Beta.BetaMessageParam[] };
  try {
    corpo = await req.json();
  } catch {
    return resposta({ erro: "Pedido inválido." }, 400);
  }
  if (!Array.isArray(corpo.messages) || corpo.messages.length === 0) return resposta({ erro: "Conversa vazia." }, 400);

  try {
    const message = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      // Se o modelo recusar um pedido por segurança, a própria API tenta de novo com outro modelo.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      cache_control: { type: "ephemeral" },
      system: corpo.system ?? "",
      tools: corpo.tools ?? [],
      messages: corpo.messages,
    });
    return resposta(message);
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return resposta({ erro: "A chave da API do Claude está errada. Confira o segredo ANTHROPIC_API_KEY no Supabase." }, 500);
    }
    if (error instanceof Anthropic.PermissionDeniedError) {
      return resposta({ erro: "A chave da API não tem permissão para usar o Claude." }, 500);
    }
    if (error instanceof Anthropic.RateLimitError) {
      return resposta({ erro: "Muitas mensagens em pouco tempo. Espere um minuto e tente de novo." }, 429);
    }
    if (error instanceof Anthropic.BadRequestError) {
      const texto = /credit balance/i.test(error.message)
        ? "Acabaram os créditos da conta da API. Coloque mais em console.anthropic.com → Billing."
        : "A API recusou o pedido: " + error.message;
      return resposta({ erro: texto }, 400);
    }
    if (error instanceof Anthropic.APIError) {
      return resposta({ erro: `O Claude está com problema agora (erro ${error.status}). Tente de novo em instantes.` }, 502);
    }
    if (error instanceof Error && /api key|apiKey|ANTHROPIC_API_KEY/i.test(error.message)) {
      return resposta({ erro: "Falta criar o segredo ANTHROPIC_API_KEY no Supabase (Edge Functions → Secrets)." }, 500);
    }
    return resposta({ erro: "Erro inesperado: " + String(error) }, 500);
  }
});
