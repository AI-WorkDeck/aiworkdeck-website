// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** What closing the account does. labelRequest: how long requests not to add the AI label are kept, empty before those terms are in force. openRequest: the line for people who still have an open request, otherwise empty. */
export function ClosingFacts({ facts, labelRequest = '', openRequest }: { facts: string[]; labelRequest?: string; openRequest: string }) {
    return (
        <ul className="mt-3 space-y-2">
            {[...facts, labelRequest, openRequest].filter(Boolean).map((fact, i) => (
                <li key={i} className="border-l-2 border-red-200 pl-3 text-[13px] leading-relaxed text-neutral-gray-medium">
                    {fact}
                </li>
            ))}
        </ul>
    );
}
