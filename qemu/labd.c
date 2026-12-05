/* labd: run in the emulated guest only. Port 18194: each connection sends one shell command
 * (ended by a zero byte) and gets its output. Port 18195: relay to 127.0.0.1:8195. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <signal.h>
#include <fcntl.h>
#include <sys/socket.h>
#include <sys/select.h>
#include <sys/wait.h>
#include <netinet/in.h>
#include <arpa/inet.h>
static int lis(int p){int s=socket(AF_INET,SOCK_STREAM,0),o=1;struct sockaddr_in a;memset(&a,0,sizeof a);
 setsockopt(s,SOL_SOCKET,SO_REUSEADDR,&o,sizeof o);a.sin_family=AF_INET;a.sin_port=htons(p);
 if(bind(s,(void*)&a,sizeof a)||listen(s,5)){perror("bind");exit(1);}return s;}
static void relay(int c){int s=socket(AF_INET,SOCK_STREAM,0);struct sockaddr_in a;char b[8192];int n;memset(&a,0,sizeof a);
 a.sin_family=AF_INET;a.sin_port=htons(8195);a.sin_addr.s_addr=inet_addr("127.0.0.1");
 if(connect(s,(void*)&a,sizeof a))return;
 for(;;){fd_set f;FD_ZERO(&f);FD_SET(c,&f);FD_SET(s,&f);select(20,&f,0,0,0);
  if(FD_ISSET(c,&f)){if((n=read(c,b,sizeof b))<=0)return;write(s,b,n);}
  if(FD_ISSET(s,&f)){if((n=read(s,b,sizeof b))<=0)return;write(c,b,n);}}}
static void run(int c){char b[65536];int n=0,k;while(n<(int)sizeof b-1&&(k=read(c,b+n,sizeof b-1-n))>0){n+=k;if(!b[n-1])break;}b[n]=0;
 dup2(c,1);dup2(c,2);open("/dev/null",0);execl("/bin/sh","sh","-c",b,(char*)0);}
int main(){int l[2],i;signal(SIGCHLD,SIG_IGN);l[0]=lis(18194);l[1]=lis(18195);if(fork())return 0;setsid();
 for(;;){fd_set f;FD_ZERO(&f);FD_SET(l[0],&f);FD_SET(l[1],&f);if(select(20,&f,0,0,0)<0)continue;
 for(i=0;i<2;i++)if(FD_ISSET(l[i],&f)){int c=accept(l[i],0,0);if(c<0)continue;if(!fork()){signal(SIGCHLD,SIG_DFL);close(l[0]);close(l[1]);if(i)relay(c);else run(c);_exit(0);}close(c);}}}
