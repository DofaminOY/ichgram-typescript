/** Группирует загруженные комментарии без изменения их исходного порядка и данных. */
export function groupCommentThreads(comments) {
    const threads = new Map();
    for (const comment of comments) {
        const id = comment.parentCommentId || comment.id;
        if (!threads.has(id)) threads.set(id, { id, root: null, replies: [] });
        const thread = threads.get(id);
        if (comment.parentCommentId) thread.replies.push(comment);
        else thread.root = comment;
    }
    return [...threads.values()];
}
