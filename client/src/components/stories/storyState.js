export const STORY_DISPLAY_MS = 5000;

/** Фильтрует истёкшие истории даже между запросами к серверу. */
export function activeGroups(groups, now = Date.now()) {
    return groups
        .map((group) => ({
            ...group,
            stories: group.stories.filter((story) => Date.parse(story.expiresAt) > now),
        }))
        .filter((group) => group.stories.length > 0);
}

/** Цвет зависит от просмотра всех активных историй конкретным аккаунтом. */
export function storyRing(group) {
    if (!group?.stories.length) return "none";
    return group.stories.every((story) => story.viewed) ? "viewed" : "new";
}

/** Открывает первую непросмотренную историю; повторный просмотр начинается сначала. */
export function firstStoryIndex(stories) {
    return Math.max(
        0,
        stories.findIndex((story) => !story.viewed),
    );
}
