import type {
  CreateReviewReplyTemplateRequest,
  ReviewReplyTemplate,
  ReviewReplyTemplateList,
  UpdateReviewReplyTemplateRequest,
} from "@asobeast/shared";
import { apiFetch } from "./client";

const PATH = "/review-reply-templates";

const templatePath = (id: string) => `${PATH}/${encodeURIComponent(id)}`;

export function getReplyTemplates(): Promise<ReviewReplyTemplateList> {
  return apiFetch<ReviewReplyTemplateList>(PATH);
}

export function createReplyTemplate(
  body: CreateReviewReplyTemplateRequest,
): Promise<ReviewReplyTemplate> {
  return apiFetch<ReviewReplyTemplate>(PATH, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateReplyTemplate(
  id: string,
  body: UpdateReviewReplyTemplateRequest,
): Promise<ReviewReplyTemplate> {
  return apiFetch<ReviewReplyTemplate>(templatePath(id), {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function deleteReplyTemplate(id: string): Promise<void> {
  return apiFetch<void>(templatePath(id), { method: "DELETE" });
}
