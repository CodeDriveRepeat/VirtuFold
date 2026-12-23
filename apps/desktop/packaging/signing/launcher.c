#include <mach-o/dyld.h>
#include <limits.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

/* A Mach-O main executable lets the signed app bundle use hardened runtime. */
int main(int argc, char **argv) {
    char executable[PATH_MAX], resolved[PATH_MAX], resources[PATH_MAX];
    uint32_t size = sizeof(executable);
    if (_NSGetExecutablePath(executable, &size) || !realpath(executable, resolved)) {
        perror("Locate VirtuFold"); return 1;
    }
    char *slash = strrchr(resolved, '/');
    if (!slash) return 1;
    *slash = '\0';
    int length = snprintf(resources, sizeof(resources), "%s/../Resources", resolved);
    if (length < 0 || length >= (int)sizeof(resources) || chdir(resources)) {
        perror("Open VirtuFold resources"); return 1;
    }
    char **args = calloc((size_t)argc + 2, sizeof(char *));
    if (!args) return 1;
    args[0] = "./node";
    args[1] = "scripts/serve.mjs";
    for (int i = 1; i < argc; i++) args[i + 1] = argv[i];
    execv(args[0], args);
    perror("Start VirtuFold");
    free(args);
    return 1;
}
