import { z } from 'zod';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export const MAX_DISPLAY_NAME = 120;
export const MAX_TITLE = 160;
export const MAX_PREVIEW = 240;
export const MAX_MESSAGE_CONTENT = 100000;
export const MAX_PROMPT_INPUT = 20000;
export const MAX_SYSTEM_PROMPT = 2000;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ALLOWED_UPLOAD_EXTENSIONS = ['.pdf', '.txt', '.docx'];

export const emailSchema = z
  .string()
  .trim()
  .min(3, 'Enter a valid email address.')
  .max(254, 'Email is too long.')
  .email('Enter a valid email address.');

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password is too long.');

export const loginFormSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.'),
});

export const registerFormSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters.')
      .max(MAX_DISPLAY_NAME, `Name cannot exceed ${MAX_DISPLAY_NAME} characters.`),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const conversationTitleSchema = z
  .string()
  .trim()
  .min(1, 'Conversation title cannot be empty.')
  .max(MAX_TITLE, `Title cannot exceed ${MAX_TITLE} characters.`);

export const profileFormSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name is required.')
    .max(MAX_DISPLAY_NAME, `Display name cannot exceed ${MAX_DISPLAY_NAME} characters.`),
  jobTitle: z.string().trim().max(120, 'Role/title is too long.').optional().default(''),
  organization: z.string().trim().max(120, 'Organization name is too long.').optional().default(''),
});

export function validateUploadFile(file: File): string | null {
  if (!file) return 'Select a file to upload.';
  if (file.size === 0) return 'The selected file is empty.';
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'File exceeds the 10 MB upload limit.';
  }
  const lower = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_UPLOAD_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasAllowedExt) {
    return 'Only PDF, TXT, and DOCX documents are supported.';
  }
  return null;
}
