import { findUserById, findUserByUsername, type User } from '@/lib/users';
import { skillPublisherUsername } from '@/lib/skill-en';

/** The account a skill is shown under: the W41 publisher override if any, else the submitting account. */
export function skillAuthor(skill: { id: string; authorId: string }): User | undefined {
  const publisher = skillPublisherUsername(skill.id);
  return (publisher && findUserByUsername(publisher)) || findUserById(skill.authorId);
}
