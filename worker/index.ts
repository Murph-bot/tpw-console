export { ShipmentExceptionWorkflow } from "./shipment-exception-workflow";

import { isExceptionCode } from "./shipment-exception";
import { EXCEPTION_RESOLVED_EVENT } from "./shipment-exception-workflow";
import type { ExceptionResolvedPayload } from "./shipment-exception-workflow";

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);

		if (url.pathname === "/api/shipment-exceptions" && request.method === "POST") {
			let body: {
				shipmentId?: unknown;
				exceptionCode?: unknown;
				note?: unknown;
			};
			try {
				body = await request.json();
			} catch {
				return Response.json({ error: "Invalid JSON body" }, { status: 400 });
			}

			if (typeof body.shipmentId !== "string" || !body.shipmentId) {
				return Response.json(
					{ error: "shipmentId is required" },
					{ status: 400 },
				);
			}
			if (!isExceptionCode(body.exceptionCode)) {
				return Response.json(
					{ error: "exceptionCode is not a known exception" },
					{ status: 400 },
				);
			}

			const caseId = crypto.randomUUID();
			try {
				await env.SHIPMENT_EXCEPTION_WORKFLOW.create({
					id: caseId,
					params: {
						shipmentId: body.shipmentId,
						exceptionCode: body.exceptionCode,
						detectedAt: new Date().toISOString(),
						note: typeof body.note === "string" ? body.note : undefined,
					},
				});
				return Response.json({ caseId }, { status: 201 });
			} catch {
				return Response.json(
					{ error: "Failed to open shipment exception" },
					{ status: 500 },
				);
			}
		}

		const exceptionMatch = url.pathname.match(
			/^\/api\/shipment-exceptions\/([^/]+)(\/resolve)?$/,
		);
		if (exceptionMatch) {
			const caseId = decodeURIComponent(exceptionMatch[1]);
			const isResolve = Boolean(exceptionMatch[2]);

			if (!isResolve && request.method === "GET") {
				try {
					const instance = await env.SHIPMENT_EXCEPTION_WORKFLOW.get(caseId);
					return Response.json(await instance.status());
				} catch {
					return Response.json(
						{ error: "Case not found" },
						{ status: 404 },
					);
				}
			}

			if (isResolve && request.method === "POST") {
				let body: Partial<ExceptionResolvedPayload>;
				try {
					body = await request.json();
				} catch {
					return Response.json({ error: "Invalid JSON body" }, { status: 400 });
				}
				if (typeof body.resolvedBy !== "string" || !body.resolvedBy) {
					return Response.json(
						{ error: "resolvedBy is required" },
						{ status: 400 },
					);
				}

				try {
					const instance = await env.SHIPMENT_EXCEPTION_WORKFLOW.get(caseId);
					await instance.sendEvent({
						type: EXCEPTION_RESOLVED_EVENT,
						payload: {
							resolvedBy: body.resolvedBy,
							note: body.note,
						} satisfies ExceptionResolvedPayload,
					});
					return Response.json({ success: true });
				} catch {
					return Response.json(
						{ error: "Failed to resolve case" },
						{ status: 500 },
					);
				}
			}
		}

		return Response.json({ error: "Not Found" }, { status: 404 });
	},
} satisfies ExportedHandler<Env>;
