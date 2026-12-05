# The browser image of the tests, with a Kerberos client and SSSD's KCM (the ticket cache of an AD-joined Linux desktop).
FROM mcr.microsoft.com/playwright:v1.49.0-noble
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends krb5-user sssd-kcm curl \
 && rm -rf /var/lib/apt/lists/*
