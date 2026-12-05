/* The part of the Linux-PAM application interface that OpenSSH uses, for Dell's libpam.so.0 (0.81.8).
 * Interface facts only (names and values of the ABI). */
#ifndef PAM_APPL_H
#define PAM_APPL_H
typedef struct pam_handle pam_handle_t;
struct pam_message { int msg_style; const char *msg; };
struct pam_response { char *resp; int resp_retcode; };
struct pam_conv {
	int (*conv)(int, const struct pam_message **, struct pam_response **, void *);
	void *appdata_ptr;
};
#define PAM_SUCCESS 0
#define PAM_OPEN_ERR 1
#define PAM_SYMBOL_ERR 2
#define PAM_SERVICE_ERR 3
#define PAM_SYSTEM_ERR 4
#define PAM_BUF_ERR 5
#define PAM_PERM_DENIED 6
#define PAM_AUTH_ERR 7
#define PAM_CRED_INSUFFICIENT 8
#define PAM_AUTHINFO_UNAVAIL 9
#define PAM_USER_UNKNOWN 10
#define PAM_MAXTRIES 11
#define PAM_NEW_AUTHTOK_REQD 12
#define PAM_ACCT_EXPIRED 13
#define PAM_SESSION_ERR 14
#define PAM_CRED_UNAVAIL 15
#define PAM_CRED_EXPIRED 16
#define PAM_CRED_ERR 17
#define PAM_CONV_ERR 19
#define PAM_AUTHTOK_ERR 20
#define PAM_IGNORE 25
#define PAM_ABORT 26
#define PAM_AUTHTOK_EXPIRED 27
#define PAM_SERVICE 1
#define PAM_USER 2
#define PAM_TTY 3
#define PAM_RHOST 4
#define PAM_CONV 5
#define PAM_AUTHTOK 6
#define PAM_OLDAUTHTOK 7
#define PAM_RUSER 8
#define PAM_USER_PROMPT 9
#define PAM_SILENT 0x8000
#define PAM_DISALLOW_NULL_AUTHTOK 1
#define PAM_ESTABLISH_CRED 2
#define PAM_DELETE_CRED 4
#define PAM_REINITIALIZE_CRED 8
#define PAM_REFRESH_CRED 16
#define PAM_CHANGE_EXPIRED_AUTHTOK 0x20
#define PAM_PROMPT_ECHO_OFF 1
#define PAM_PROMPT_ECHO_ON 2
#define PAM_ERROR_MSG 3
#define PAM_TEXT_INFO 4
#define PAM_MAX_NUM_MSG 32
#define PAM_MAX_MSG_SIZE 512
#define PAM_MAX_RESP_SIZE 512
int pam_start(const char *, const char *, const struct pam_conv *, pam_handle_t **);
int pam_end(pam_handle_t *, int);
int pam_authenticate(pam_handle_t *, int);
int pam_setcred(pam_handle_t *, int);
int pam_acct_mgmt(pam_handle_t *, int);
int pam_open_session(pam_handle_t *, int);
int pam_close_session(pam_handle_t *, int);
int pam_chauthtok(pam_handle_t *, int);
int pam_set_item(pam_handle_t *, int, const void *);
int pam_get_item(const pam_handle_t *, int, const void **);
const char *pam_strerror(pam_handle_t *, int);
int pam_putenv(pam_handle_t *, const char *);
const char *pam_getenv(pam_handle_t *, const char *);
char **pam_getenvlist(pam_handle_t *);
#endif
